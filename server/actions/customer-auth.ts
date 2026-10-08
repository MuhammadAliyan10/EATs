"use server";

import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/database/db";
import { customerAccounts, customerOtpChallenges } from "@/database/schema";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createCustomerSession, deleteCustomerSession, getCustomerSession } from "@/lib/auth/customer-session";
import { consumeCustomerAuthAttempt } from "@/lib/auth/rate-limit";
import { pakistaniPhoneForWhatsApp } from "@/lib/phone";
import { customerLoginSchema, customerPasswordResetSchema, customerPhoneSchema, customerSignupPasswordSchema, customerSignupSchema, customerSignupVerificationSchema } from "@/lib/customer/validation";
import { getPublishedAcceptanceKeys, recordPublishedLegalAcceptances } from "@/lib/legal/acceptance";

const OTP_LIFETIME_MS = 5 * 60_000;
const OTP_RESEND_MS = 60_000;
const OTP_MAX_ATTEMPTS = 5;
const SIGNUP_VERIFICATION_SECONDS = 5 * 60;
const SIGNUP_VERIFICATION_COOKIE = "eats_signup_verified";
const DUMMY_PASSWORD_HASH = "$2b$12$GZdFyH700bnL5C60fQwNaOidrT.Qq2uXqSP1S3RE54aYl.CaVX20a";
const genericRecoveryMessage = "If the number can be verified, we’ll send a code shortly.";

type OtpPurpose = "signup" | "password_reset";
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function authSigningSecret(): string {
  const secret = process.env.CUSTOMER_OTP_SECRET ?? process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("Customer verification is not configured.");
  return secret;
}

function otpDigest(phone: string, purpose: OtpPurpose, code: string): string {
  return createHmac("sha256", authSigningSecret()).update(`eats:customer-otp:v1:${purpose}:${phone}:${code}`).digest("hex");
}

function constantTimeHexEqual(first: string, second: string): boolean {
  if (!/^[a-f\d]{64}$/i.test(first) || !/^[a-f\d]{64}$/i.test(second)) return false;
  return timingSafeEqual(Buffer.from(first, "hex"), Buffer.from(second, "hex"));
}

async function deliverCustomerOtp(phone: string, code: string): Promise<void> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const templateName = process.env.WHATSAPP_OTP_TEMPLATE_NAME;
  const language = process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE ?? "en";
  if (!accessToken || !phoneNumberId || !templateName || !/^[a-z0-9_]{1,512}$/i.test(templateName) || !/^[a-z]{2}(?:_[A-Z]{2})?$/.test(language)) {
    throw new Error("The approved WhatsApp authentication template is not configured.");
  }
  const response = await fetch(`https://graph.facebook.com/v25.0/${phoneNumberId}/messages`, {
    method: "POST",
    signal: AbortSignal.timeout(8_000),
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: pakistaniPhoneForWhatsApp(phone),
      type: "template",
      template: {
        name: templateName,
        language: { code: language },
        components: [{ type: "body", parameters: [{ type: "text", text: code }] }],
      },
    }),
  });
  if (!response.ok) throw new Error("WhatsApp did not accept the verification message.");
}

async function createOtp(phone: string, purpose: OtpPurpose): Promise<"sent" | "cooldown" | "unavailable"> {
  if (!(await consumeCustomerAuthAttempt("otp", phone, { account: 3, address: 20 }, 15 * 60_000))) return "cooldown";
  const now = new Date();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const challenge = await db.transaction(async (tx) => {
    // Serialize resend checks per phone+purpose so concurrent requests cannot
    // bypass cooldown and leave multiple live codes.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`customer-otp:${purpose}:${phone}`}, 0))`);
    const [lastChallenge] = await tx.select({ resendAvailableAt: customerOtpChallenges.resendAvailableAt })
      .from(customerOtpChallenges)
      .where(and(eq(customerOtpChallenges.phone, phone), eq(customerOtpChallenges.purpose, purpose)))
      .orderBy(desc(customerOtpChallenges.createdAt)).limit(1);
    if (lastChallenge && lastChallenge.resendAvailableAt > now) return { id: null, cooldown: true };

    await tx.update(customerOtpChallenges).set({ consumedAt: now })
      .where(and(eq(customerOtpChallenges.phone, phone), eq(customerOtpChallenges.purpose, purpose), isNull(customerOtpChallenges.consumedAt)));
    const [inserted] = await tx.insert(customerOtpChallenges).values({
      phone,
      purpose,
      codeHash: otpDigest(phone, purpose, code),
      expiresAt: new Date(now.getTime() + OTP_LIFETIME_MS),
      resendAvailableAt: new Date(now.getTime() + OTP_RESEND_MS),
    }).returning({ id: customerOtpChallenges.id });
    return { id: inserted?.id ?? null, cooldown: false };
  });
  if (challenge.cooldown) return "cooldown";
  if (!challenge.id) return "unavailable";
  try {
    await deliverCustomerOtp(phone, code);
    return "sent";
  } catch {
    await db.delete(customerOtpChallenges).where(eq(customerOtpChallenges.id, challenge.id));
    console.error("[customer-auth] Verification message delivery failed.");
    return "unavailable";
  }
}

async function consumeOtp(tx: Transaction, phone: string, purpose: OtpPurpose, code: string): Promise<boolean> {
  const now = new Date();
  const [challenge] = await tx.select({
    id: customerOtpChallenges.id,
    codeHash: customerOtpChallenges.codeHash,
    attempts: customerOtpChallenges.attempts,
  }).from(customerOtpChallenges)
    .where(and(
      eq(customerOtpChallenges.phone, phone),
      eq(customerOtpChallenges.purpose, purpose),
      isNull(customerOtpChallenges.consumedAt),
      gt(customerOtpChallenges.expiresAt, now),
    ))
    .orderBy(desc(customerOtpChallenges.createdAt))
    .limit(1)
    .for("update");
  if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) return false;
  if (!constantTimeHexEqual(challenge.codeHash, otpDigest(phone, purpose, code))) {
    await tx.update(customerOtpChallenges).set({ attempts: sql`${customerOtpChallenges.attempts} + 1` })
      .where(eq(customerOtpChallenges.id, challenge.id));
    return false;
  }
  const consumed = await tx.update(customerOtpChallenges).set({ consumedAt: now })
    .where(and(eq(customerOtpChallenges.id, challenge.id), isNull(customerOtpChallenges.consumedAt)))
    .returning({ id: customerOtpChallenges.id });
  return consumed.length === 1;
}

function signSignupTicket(payload: string): string {
  return createHmac("sha256", authSigningSecret()).update(`eats:signup-verified:v1:${payload}`).digest("hex");
}

async function setSignupVerificationCookie(phone: string, fullName: string): Promise<void> {
  const payload = Buffer.from(JSON.stringify({
    phone,
    fullName,
    expiresAt: Date.now() + SIGNUP_VERIFICATION_SECONDS * 1000,
    nonce: randomBytes(16).toString("hex"),
  })).toString("base64url");
  const value = `${payload}.${signSignupTicket(payload)}`;
  const cookieStore = await cookies();
  cookieStore.set(SIGNUP_VERIFICATION_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/account/signup",
    maxAge: SIGNUP_VERIFICATION_SECONDS,
  });
}

async function readSignupVerificationCookie(): Promise<{ phone: string; fullName: string } | null> {
  const token = (await cookies()).get(SIGNUP_VERIFICATION_COOKIE)?.value;
  if (!token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || !constantTimeHexEqual(signSignupTicket(payload), signature)) return null;
  try {
    const parsed = z.object({
      phone: z.string().regex(/^03\d{9}$/),
      fullName: z.string().trim().min(2).max(120),
      expiresAt: z.number().int(),
      nonce: z.string().regex(/^[a-f\d]{32}$/),
    }).strict().safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as unknown);
    if (!parsed.success || parsed.data.expiresAt <= Date.now()) return null;
    return { phone: parsed.data.phone, fullName: parsed.data.fullName };
  } catch {
    return null;
  }
}

async function clearSignupVerificationCookie(): Promise<void> {
  (await cookies()).set(SIGNUP_VERIFICATION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/account/signup",
    maxAge: 0,
  });
}

export async function startCustomerSignup(rawIdentity: unknown) {
  const parsed = customerSignupSchema.safeParse(rawIdentity);
  if (!parsed.success) return { success: false, error: "Enter your name and a valid Pakistani mobile number." };
  await clearSignupVerificationCookie();
  try {
    if (!(await consumeCustomerAuthAttempt("signup", parsed.data.phone, { account: 5, address: 20 }))) {
      return { success: true, message: genericRecoveryMessage };
    }
    const [existing] = await db.select({ id: customerAccounts.id }).from(customerAccounts)
      .where(eq(customerAccounts.phone, parsed.data.phone)).limit(1);
    if (!existing) {
      const result = await createOtp(parsed.data.phone, "signup");
      if (result === "unavailable") console.error("[customer-auth] Signup OTP could not be delivered.");
    }
    return { success: true, message: "If this number is eligible, a verification code has been sent." };
  } catch {
    console.error("[customer-auth] Signup verification could not be started.");
    return { success: false, error: "Signup is temporarily unavailable. Please try again." };
  }
}

export async function verifyCustomerSignup(rawInput: unknown) {
  const parsed = customerSignupVerificationSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, error: "Check your name, mobile number, password, and code." };
  try {
    if (!(await consumeCustomerAuthAttempt("signup", parsed.data.phone, { account: 5, address: 20 }))) {
      return { success: false, error: "Too many attempts. Wait a few minutes and try again." };
    }
    const verified = await db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: customerAccounts.id }).from(customerAccounts).where(eq(customerAccounts.phone, parsed.data.phone)).limit(1);
      if (existing) return false;
      const verified = await consumeOtp(tx, parsed.data.phone, "signup", parsed.data.code);
      return verified;
    });
    if (!verified) return { success: false, error: "The code is invalid or expired. Request a new code and try again." };
    await setSignupVerificationCookie(parsed.data.phone, parsed.data.fullName);
    return { success: true, message: "Number verified. Create your password to finish." };
  } catch {
    console.error("[customer-auth] Signup could not be completed.");
    return { success: false, error: "We couldn’t complete signup. Check the details or request a new code." };
  }
}

/** Complete signup only after OTP verification has created a short-lived HttpOnly proof cookie. */
export async function completeCustomerSignup(rawPassword: unknown) {
  const parsed = z.object({ password: customerSignupPasswordSchema.shape.password, legalAccepted: z.boolean().default(false) }).strict().safeParse(rawPassword);
  if (!parsed.success) return { success: false, error: "Choose a password with at least 10 characters." };
  try {
    const verification = await readSignupVerificationCookie();
    if (!verification) return { success: false, error: "Verify your mobile number again before creating a password." };
    if (!(await consumeCustomerAuthAttempt("signup", verification.phone, { account: 5, address: 20 }))) {
      return { success: false, error: "Too many attempts. Wait a few minutes and try again." };
    }
    const signupLegalKeys = getPublishedAcceptanceKeys("customer_signup");
    if (signupLegalKeys.length && !parsed.data.legalAccepted) return { success: false, error: "Review and accept the current Terms of Service before creating your account." };
    const passwordHash = await hashPassword(parsed.data.password);
    const created = await db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: customerAccounts.id }).from(customerAccounts).where(eq(customerAccounts.phone, verification.phone)).limit(1);
      if (existing) return null;
      const [account] = await tx.insert(customerAccounts).values({
        fullName: verification.fullName,
        phone: verification.phone,
        passwordHash,
        phoneVerifiedAt: new Date(),
      }).returning({ id: customerAccounts.id, fullName: customerAccounts.fullName, phone: customerAccounts.phone, sessionVersion: customerAccounts.sessionVersion });
      if (account && parsed.data.legalAccepted && signupLegalKeys.length) {
        await recordPublishedLegalAcceptances(tx, { keys: signupLegalKeys.filter((key) => key === "consumer-terms"), context: "customer_signup", action: "accepted", subjectId: `customer:${account.id}`, customerAccountId: account.id });
        await recordPublishedLegalAcceptances(tx, { keys: signupLegalKeys.filter((key) => key === "privacy"), context: "customer_signup", action: "acknowledged", subjectId: `customer:${account.id}`, customerAccountId: account.id });
      }
      return account ?? null;
    });
    if (!created) {
      await clearSignupVerificationCookie();
      return { success: false, error: "An account may already exist for this number. Sign in or use another number." };
    }
    await clearSignupVerificationCookie();
    await createCustomerSession(created);
    return { success: true, message: "Your account is ready." };
  } catch {
    console.error("[customer-auth] Signup could not be completed.");
    return { success: false, error: "We couldn’t complete signup. Please try again." };
  }
}

export async function loginCustomer(rawInput: unknown) {
  const parsed = customerLoginSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, error: "Enter a valid mobile number and password." };
  try {
    if (!(await consumeCustomerAuthAttempt("login", parsed.data.phone, { account: 8, address: 30 }))) {
      return { success: false, error: "Too many sign-in attempts. Wait a few minutes and try again." };
    }
    const [account] = await db.select({
      id: customerAccounts.id,
      fullName: customerAccounts.fullName,
      phone: customerAccounts.phone,
      passwordHash: customerAccounts.passwordHash,
      status: customerAccounts.status,
      phoneVerifiedAt: customerAccounts.phoneVerifiedAt,
      sessionVersion: customerAccounts.sessionVersion,
    }).from(customerAccounts).where(eq(customerAccounts.phone, parsed.data.phone)).limit(1);
    const passwordMatches = await verifyPassword(parsed.data.password, account?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!account || account.status !== "active" || !account.phoneVerifiedAt || !passwordMatches) {
      return { success: false, error: "Invalid mobile number or password." };
    }
    await createCustomerSession({ id: account.id, fullName: account.fullName, phone: account.phone, sessionVersion: account.sessionVersion });
    return { success: true, message: "Signed in." };
  } catch (error) {
    console.error("[customer-auth] Sign-in failed unexpectedly.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return { success: false, error: "Sign-in is temporarily unavailable. Please try again." };
  }
}

export async function startCustomerPasswordReset(rawPhone: unknown) {
  const parsed = customerPhoneSchema.safeParse(rawPhone);
  if (!parsed.success) return { success: true, message: genericRecoveryMessage };
  try {
    if (!(await consumeCustomerAuthAttempt("recovery", parsed.data, { account: 3, address: 15 }))) {
      return { success: true, message: genericRecoveryMessage };
    }
    const [account] = await db.select({ id: customerAccounts.id }).from(customerAccounts)
      .where(eq(customerAccounts.phone, parsed.data)).limit(1);
    if (account) {
      const result = await createOtp(parsed.data, "password_reset");
      if (result === "unavailable") console.error("[customer-auth] Recovery OTP could not be delivered.");
    }
    return { success: true, message: genericRecoveryMessage };
  } catch {
    console.error("[customer-auth] Password recovery could not be started.");
    return { success: false, error: "Recovery is temporarily unavailable. Please try again later." };
  }
}

export async function resetCustomerPassword(rawInput: unknown) {
  const parsed = customerPasswordResetSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, error: "Check the mobile number, code, and new password." };
  try {
    if (!(await consumeCustomerAuthAttempt("recovery", parsed.data.phone, { account: 3, address: 15 }))) {
      return { success: false, error: "Too many attempts. Wait a few minutes and try again." };
    }
    const passwordHash = await hashPassword(parsed.data.newPassword);
    const account = await db.transaction(async (tx) => {
      const verified = await consumeOtp(tx, parsed.data.phone, "password_reset", parsed.data.code);
      if (!verified) return null;
      const [updated] = await tx.update(customerAccounts).set({
        passwordHash,
        sessionVersion: sql`${customerAccounts.sessionVersion} + 1`,
        updatedAt: new Date(),
      }).where(and(eq(customerAccounts.phone, parsed.data.phone), eq(customerAccounts.status, "active")))
        .returning({ id: customerAccounts.id, fullName: customerAccounts.fullName, phone: customerAccounts.phone, sessionVersion: customerAccounts.sessionVersion });
      return updated ?? null;
    });
    if (!account) return { success: false, error: "The code is invalid or expired. Request a new code and try again." };
    await createCustomerSession(account);
    return { success: true, message: "Password updated." };
  } catch {
    console.error("[customer-auth] Password reset failed.");
    return { success: false, error: "We couldn’t update the password. Request a new code and try again." };
  }
}

export async function logoutCustomer() {
  await deleteCustomerSession();
  return { success: true };
}

export async function getSignedInCustomer() {
  return await getCustomerSession();
}
