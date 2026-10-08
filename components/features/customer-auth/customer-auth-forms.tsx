"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, LoaderCircle, LockKeyhole, Phone, UserRound } from "lucide-react";
import { OTPInput, REGEXP_ONLY_DIGITS, type SlotProps } from "input-otp";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { customerLoginSchema, customerPhoneSchema, customerSignupSchema, customerSignupPasswordFormSchema, customerSignupVerificationSchema, customerPasswordResetSchema, type CustomerLoginInput, type CustomerSignupInput, type CustomerSignupPasswordInput } from "@/lib/customer/validation";
import { completeCustomerSignup, loginCustomer, resetCustomerPassword, startCustomerPasswordReset, startCustomerSignup, verifyCustomerSignup } from "@/server/actions/customer-auth";
import { mergeAnonymousDiscovery } from "@/server/actions/customer-discovery";
import { clearAnonymousTransferState, readAnonymousDiscoveryProfile } from "@/lib/customer/anonymous-profile";
import { areLegalDocumentsEffective } from "@/lib/legal/documents";
import Link from "next/link";

async function mergeAnonymousStateAfterAuth() {
  try {
    const profile = readAnonymousDiscoveryProfile();
    const result = await mergeAnonymousDiscovery(profile);
    if (result.success) clearAnonymousTransferState();
  } catch {
    // Account access must not depend on browser storage being available.
  }
}

function FormField({ id, label, icon: Icon, error, children }: {
  id: string; label: string; icon: typeof Phone; error?: string; children: React.ReactNode;
}) {
  return <div className="pt-2"><div className="relative z-0 mt-1">{children}<label htmlFor={id} className="absolute top-3 -z-10 origin-[0] -translate-y-6 scale-75 transform inline-flex items-center text-sm text-muted-foreground duration-300 peer-placeholder-shown:translate-y-0 peer-placeholder-shown:scale-100 peer-focus:-translate-y-6 peer-focus:scale-75 peer-focus:start-0 peer-focus:text-primary"><Icon className="mr-1.5 size-4" aria-hidden="true" />{label}</label></div>{error ? <p className="mt-2 text-sm text-destructive" role="alert">{error}</p> : null}</div>;
}

function OtpCodeInput({ id, label, value, onChange }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <OTPInput
      id={id}
      aria-label={label}
      autoComplete="one-time-code"
      inputMode="numeric"
      pattern={REGEXP_ONLY_DIGITS}
      maxLength={6}
      value={value}
      onChange={(nextValue) => onChange(nextValue.replace(/\D/g, "").slice(0, 6))}
      containerClassName="flex w-full max-w-sm items-center justify-between gap-2"
      render={({ slots }) => <>
        {slots.map((slot, index) => <OtpCodeSlot key={index} {...slot} />)}
      </>}
    />
  </div>;
}

function OtpCodeSlot({ char, isActive, hasFakeCaret }: SlotProps) {
  return <div className={`relative flex size-12 flex-1 items-center justify-center rounded-md border bg-background text-lg font-semibold tabular-nums transition-colors ${isActive ? "border-primary ring-2 ring-primary/20" : "border-input"}`}>
    {char}
    {hasFakeCaret ? <span className="h-5 w-px animate-pulse bg-foreground" aria-hidden="true" /> : null}
  </div>;
}

function PasswordField({ id, label, error, value, onChange, autoComplete, minLength }: {
  id: string; label: string; error?: string; value: string; onChange: (value: string) => void; autoComplete: string; minLength?: number;
}) {
  const [visible, setVisible] = useState(false);
  return <FormField id={id} label={label} icon={LockKeyhole} error={error}><Input id={id} type={visible ? "text" : "password"} value={value} onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete} minLength={minLength} maxLength={128} placeholder=" " className="peer block h-auto w-full appearance-none rounded-none border-0 border-b-2 border-foreground/20 bg-transparent px-0 py-2.5 pr-10 text-sm text-foreground shadow-none focus-visible:border-primary focus-visible:ring-0" required /><button type="button" className="absolute right-0 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setVisible((current) => !current)} aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible}>{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></FormField>;
}

export function CustomerLoginForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const form = useForm<CustomerLoginInput>({ resolver: zodResolver(customerLoginSchema), defaultValues: { phone: "", password: "" } });
  const password = useWatch({ control: form.control, name: "password" });
  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const result = await loginCustomer(values);
    if (!result.success) { setServerError(result.error ?? "Sign-in failed. Try again."); return; }
    await mergeAnonymousStateAfterAuth();
    router.replace("/account");
    router.refresh();
  });

  return <form onSubmit={onSubmit} className="space-y-6" noValidate>
    <div className="pt-2">
      <div className="relative z-0 mt-1">
        <input
          id="customer-login-phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          maxLength={24}
          placeholder=" "
          aria-invalid={Boolean(form.formState.errors.phone)}
          className="peer block w-full appearance-none border-0 border-b-2 border-foreground/20 bg-transparent px-0 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-0"
          {...form.register("phone")}
        />
        <label htmlFor="customer-login-phone" className="absolute top-3 -z-10 origin-[0] -translate-y-6 scale-75 transform inline-flex items-center text-sm text-muted-foreground duration-300 peer-placeholder-shown:translate-y-0 peer-placeholder-shown:scale-100 peer-focus:-translate-y-6 peer-focus:scale-75 peer-focus:start-0 peer-focus:text-primary">
          <Phone aria-hidden="true" className="mr-1.5 size-4" />Mobile number
        </label>
      </div>
      {form.formState.errors.phone?.message ? <p className="mt-2 text-sm text-destructive" role="alert">{form.formState.errors.phone.message}</p> : null}
    </div>
    <div className="pt-2">
      <div className="relative z-0 mt-1">
        <input
          id="customer-login-password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          maxLength={128}
          placeholder=" "
          value={password}
          aria-invalid={Boolean(form.formState.errors.password)}
          onChange={(event) => form.setValue("password", event.target.value, { shouldDirty: true, shouldValidate: form.formState.isSubmitted })}
          className="peer block w-full appearance-none border-0 border-b-2 border-foreground/20 bg-transparent px-0 py-2.5 pr-10 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-0"
        />
        <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)} className="absolute right-0 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          {showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
        </button>
        <label htmlFor="customer-login-password" className="absolute top-3 -z-10 origin-[0] -translate-y-6 scale-75 transform inline-flex items-center text-sm text-muted-foreground duration-300 peer-placeholder-shown:translate-y-0 peer-placeholder-shown:scale-100 peer-focus:-translate-y-6 peer-focus:scale-75 peer-focus:start-0 peer-focus:text-primary">
          <LockKeyhole aria-hidden="true" className="mr-1.5 size-4" />Password
        </label>
      </div>
      {form.formState.errors.password?.message ? <p className="mt-2 text-sm text-destructive" role="alert">{form.formState.errors.password.message}</p> : null}
    </div>
    {serverError ? <p role="alert" className="text-sm text-destructive">{serverError}</p> : null}
    <Button type="submit" disabled={form.formState.isSubmitting} className="h-11 w-full bg-primary font-semibold text-[15px] text-primary-foreground hover:bg-primary/90">{form.formState.isSubmitting ? <><LoaderCircle className="mr-2 size-4 animate-spin" />Signing in…</> : "Sign in"}</Button>
  </form>;
}

export function CustomerSignupForm() {
  const router = useRouter();
  const [step, setStep] = useState<"details" | "otp" | "password">("details");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const signupTermsAreEffective = areLegalDocumentsEffective(["consumer-terms", "privacy"]);
  const form = useForm<CustomerSignupInput>({ resolver: zodResolver(customerSignupSchema), mode: "onTouched", defaultValues: { fullName: "", phone: "" } });
  const passwordForm = useForm<CustomerSignupPasswordInput>({ resolver: zodResolver(customerSignupPasswordFormSchema), mode: "onTouched", defaultValues: { password: "", confirmPassword: "" } });
  const password = useWatch({ control: passwordForm.control, name: "password" });
  const confirmPassword = useWatch({ control: passwordForm.control, name: "confirmPassword" });

  const requestCode = form.handleSubmit(async (values) => {
    setServerError(null); setNotice(null);
    const result = await startCustomerSignup(values);
    if (!result.success) { setServerError(result.error ?? "Couldn’t send a verification code."); return; }
    setStep("otp");
    setNotice("If this number is eligible, a verification code has been sent on WhatsApp.");
  });

  async function verifyCode() {
    setServerError(null); setNotice(null);
    const parsed = customerSignupVerificationSchema.safeParse({ ...form.getValues(), code });
    if (!parsed.success) { setServerError(parsed.error.issues[0]?.message ?? "Check the details and try again."); return; }
    const result = await verifyCustomerSignup(parsed.data);
    if (!result.success) { setServerError(result.error ?? "Couldn’t verify the code."); return; }
    setStep("password");
    setNotice("Your mobile number is verified. Set a password to finish creating your account.");
  }

  async function createAccount(values: CustomerSignupPasswordInput) {
    setServerError(null);
    const result = await completeCustomerSignup({ password: values.password, legalAccepted });
    if (!result.success) { setServerError(result.error ?? "Couldn’t finish creating your account."); return; }
    await mergeAnonymousStateAfterAuth();
    router.replace("/account");
    router.refresh();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    if (step === "details") void requestCode(event);
    else if (step === "otp") void verifyCode();
    else void passwordForm.handleSubmit(createAccount)(event);
  }

  return <form onSubmit={handleSubmit} className="space-y-5" noValidate>
    {step === "details" ? <>
      <p className="text-sm font-medium text-muted-foreground">Your name and mobile number</p>
      <FormField id="customer-signup-name" label="Full name" icon={UserRound} error={form.formState.errors.fullName?.message}><Input id="customer-signup-name" autoComplete="name" maxLength={120} placeholder=" " className="peer block h-auto w-full appearance-none rounded-none border-0 border-b-2 border-foreground/20 bg-transparent px-0 py-2.5 text-sm text-foreground shadow-none focus-visible:border-primary focus-visible:ring-0" {...form.register("fullName")} /></FormField>
      <FormField id="customer-signup-phone" label="Pakistani mobile number" icon={Phone} error={form.formState.errors.phone?.message}><Input id="customer-signup-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder=" " maxLength={24} className="peer block h-auto w-full appearance-none rounded-none border-0 border-b-2 border-foreground/20 bg-transparent px-0 py-2.5 text-sm text-foreground shadow-none focus-visible:border-primary focus-visible:ring-0" {...form.register("phone")} /></FormField>
    </> : null}
    {step === "otp" ? <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-sm font-medium">Verify your number</p><p className="mt-1 truncate text-sm text-muted-foreground">Code sent to {form.getValues("phone")}</p></div>
        <Button type="button" variant="ghost" size="sm" className="shrink-0 text-primary" onClick={() => { setStep("details"); setCode(""); setServerError(null); setNotice(null); }}>Change</Button>
      </div>
      <OtpCodeInput id="customer-signup-code" label="WhatsApp verification code" value={code} onChange={setCode} />
    </> : null}
    {step === "password" ? <>
      <div className="rounded-md border border-emerald-600/20 bg-emerald-600/5 px-3 py-2 text-sm text-emerald-800">Mobile number verified: {form.getValues("phone")}</div>
      <PasswordField id="customer-signup-password" label="Create password" error={passwordForm.formState.errors.password?.message} value={password} onChange={(value) => passwordForm.setValue("password", value, { shouldDirty: true, shouldValidate: passwordForm.formState.isSubmitted })} autoComplete="new-password" minLength={10} />
      <PasswordField id="customer-signup-confirm-password" label="Retype password" error={passwordForm.formState.errors.confirmPassword?.message} value={confirmPassword} onChange={(value) => passwordForm.setValue("confirmPassword", value, { shouldDirty: true, shouldValidate: passwordForm.formState.isSubmitted })} autoComplete="new-password" minLength={10} />
      {signupTermsAreEffective ? <label className="flex items-start gap-2 text-sm leading-5"><input type="checkbox" className="mt-1 size-4 accent-primary" checked={legalAccepted} onChange={(event) => setLegalAccepted(event.target.checked)} required /><span>I agree to the <Link href="/legal/terms" className="text-primary underline">Terms of Service</Link> and acknowledge the <Link href="/legal/privacy" className="text-primary underline">Privacy Policy</Link>.</span></label> : null}
    </> : null}
    {notice ? <p className="text-sm text-muted-foreground" role="status">{notice}</p> : null}
    {serverError ? <p role="alert" className="text-sm text-destructive">{serverError}</p> : null}
    <Button type="submit" disabled={form.formState.isSubmitting || passwordForm.formState.isSubmitting || (step === "password" && signupTermsAreEffective && !legalAccepted)} className="h-11 w-full bg-primary font-semibold text-[15px] text-primary-foreground hover:bg-primary/90">
      {form.formState.isSubmitting || passwordForm.formState.isSubmitting ? <><LoaderCircle className="mr-2 size-4 animate-spin" />{step === "details" ? "Sending code…" : step === "otp" ? "Verifying…" : "Creating account…"}</> : step === "details" ? "Send WhatsApp code" : step === "otp" ? "Verify number" : "Create account"}
    </Button>
  </form>;
}

export function CustomerPasswordResetForm() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [requested, setRequested] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    setBusy(true); setError(null); setNotice(null);
    const parsedPhone = customerPhoneSchema.safeParse(phone);
    if (!parsedPhone.success) { setError(parsedPhone.error.issues[0]?.message ?? "Enter a valid mobile number."); setBusy(false); return; }
    const result = await startCustomerPasswordReset(parsedPhone.data);
    if (!result.success) setError(result.error ?? "Recovery is temporarily unavailable.");
    else { setRequested(true); setNotice(result.message ?? "If this number can be verified, we’ll send a code shortly."); }
    setBusy(false);
  }

  async function submitReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null);
    const parsed = customerPasswordResetSchema.safeParse({ phone, code, newPassword: password });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the details and try again."); setBusy(false); return; }
    const result = await resetCustomerPassword(parsed.data);
    if (!result.success) { setError(result.error ?? "Couldn’t reset password."); setBusy(false); return; }
    router.replace("/account"); router.refresh();
  }

  return <form onSubmit={submitReset} className="space-y-5" noValidate>
    <FormField id="reset-phone" label="Mobile number" icon={Phone}><Input id="reset-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder=" " maxLength={24} className="peer block h-auto w-full appearance-none rounded-none border-0 border-b-2 border-foreground/20 bg-transparent px-0 py-2.5 text-sm text-foreground shadow-none focus-visible:border-primary focus-visible:ring-0" value={phone} onChange={(event) => setPhone(event.target.value)} /></FormField>
    {!requested ? <Button type="button" disabled={busy} onClick={() => void sendCode()} className="h-12 w-full bg-primary text-white hover:bg-primary/90">{busy ? "Sending code…" : "Send recovery code"}</Button> : <>
      <OtpCodeInput id="reset-code" label="WhatsApp recovery code" value={code} onChange={setCode} />
      <PasswordField id="reset-password" label="New password" value={password} onChange={setPassword} autoComplete="new-password" minLength={10} />
      {notice ? <p role="status" className="text-sm text-muted-foreground">{notice}</p> : null}
      <Button type="submit" disabled={busy} className="h-12 w-full bg-primary text-white hover:bg-primary/90">{busy ? "Updating password…" : "Reset password"}</Button>
    </>}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
  </form>;
}
