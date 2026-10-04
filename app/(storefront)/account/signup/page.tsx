import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CustomerSignupForm } from "@/components/features/customer-auth/customer-auth-forms";
import { CustomerAuthShell } from "@/components/features/customer-auth/customer-auth-shell";
import { getCustomerSession } from "@/lib/auth/customer-session";

export const metadata: Metadata = { title: "Create account | Eats", robots: { index: false, follow: false } };

export default async function CustomerSignupPage() {
  if (await getCustomerSession()) redirect("/account");
  return <CustomerAuthShell title="Create your account" description="Verify your Pakistani mobile number, then choose a password.">
    <CustomerSignupForm />
    <p className="mt-5 text-center text-sm text-muted-foreground">Already have an account? <Link href="/account/login" className="font-medium text-primary hover:underline">Sign in</Link></p>
  </CustomerAuthShell>;
}
