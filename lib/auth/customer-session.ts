import "server-only";

import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/database/db";
import { customerAccounts } from "@/database/schema";

const COOKIE_NAME = "eats_customer_session";
const CUSTOMER_MODE_COOKIE = "eats_customer_mode";
const CUSTOMER_CACHE_COOKIE = "eats_customer_cache";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const ISSUER = "eats";
const AUDIENCE = "eats-customer";

export interface CustomerSession {
  id: string;
  fullName: string;
  phone: string;
  sessionVersion: number;
}

function signingKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("Customer sessions are not configured.");
  return new TextEncoder().encode(secret);
}

export async function createCustomerSession(account: CustomerSession): Promise<void> {
  const token = await new SignJWT({ ver: account.sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject(account.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(signingKey());
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  // Non-sensitive client hint prevents authenticated browsing from being
  // written into the transferable anonymous preference cache.
  cookieStore.set(CUSTOMER_MODE_COOKIE, "1", {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  cookieStore.set(CUSTOMER_CACHE_COOKIE, randomUUID(), {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function deleteCustomerSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
  cookieStore.delete(CUSTOMER_MODE_COOKIE);
  cookieStore.delete(CUSTOMER_CACHE_COOKIE);
}

/** Database lookup revokes all customer JWTs immediately after password/status changes. */
export async function getCustomerSession(): Promise<CustomerSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof payload.sub !== "string" || !Number.isInteger(payload.ver)) return null;
    const [account] = await db.select({
      id: customerAccounts.id,
      fullName: customerAccounts.fullName,
      phone: customerAccounts.phone,
      status: customerAccounts.status,
      phoneVerifiedAt: customerAccounts.phoneVerifiedAt,
      sessionVersion: customerAccounts.sessionVersion,
    }).from(customerAccounts).where(eq(customerAccounts.id, payload.sub)).limit(1);
    if (!account || account.status !== "active" || !account.phoneVerifiedAt || account.sessionVersion !== payload.ver) return null;
    return { id: account.id, fullName: account.fullName, phone: account.phone, sessionVersion: account.sessionVersion };
  } catch {
    return null;
  }
}
