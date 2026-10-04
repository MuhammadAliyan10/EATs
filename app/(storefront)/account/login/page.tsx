import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CustomerLoginForm } from "@/components/features/customer-auth/customer-auth-forms";
import { CustomerAuthShell } from "@/components/features/customer-auth/customer-auth-shell";
import { getCustomerSession } from "@/lib/auth/customer-session";

export const metadata: Metadata = { title: "Sign in | Eats", robots: { index: false, follow: false } };

export default async function CustomerLoginPage() {
  if (await getCustomerSession()) redirect("/account");
  return <CustomerAuthShell title="Welcome back" description="Sign in to see your saved places, preferences, and orders.">
    <CustomerLoginForm />
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
      <Link href="/account/reset-password" className="font-medium text-primary hover:underline">Forgot password?</Link>
      <Link href="/account/signup" className="font-medium text-primary hover:underline">Create an account</Link>
    </div>
  </CustomerAuthShell>;
}
