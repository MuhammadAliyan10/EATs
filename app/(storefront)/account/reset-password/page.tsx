import type { Metadata } from "next";
import Link from "next/link";
import { CustomerPasswordResetForm } from "@/components/features/customer-auth/customer-auth-forms";
import { CustomerAuthShell } from "@/components/features/customer-auth/customer-auth-shell";

export const metadata: Metadata = { title: "Reset password | Eats", robots: { index: false, follow: false } };

export default function CustomerPasswordResetPage() {
  return <CustomerAuthShell title="Reset your password" description="We’ll send a one-time code to your verified WhatsApp number.">
    <CustomerPasswordResetForm />
    <p className="mt-5 text-center text-sm"><Link href="/account/login" className="font-medium text-primary hover:underline">Back to sign in</Link></p>
  </CustomerAuthShell>;
}
