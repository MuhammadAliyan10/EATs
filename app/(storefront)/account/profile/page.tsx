import { redirect } from "next/navigation";
import { CustomerProfileForm } from "@/components/features/customer-auth/customer-account-forms";
import { getCustomerSession } from "@/lib/auth/customer-session";

export default async function CustomerProfilePage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/account/login");
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8"><p className="text-sm font-semibold text-primary">Your account</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Profile</h1><p className="mb-7 mt-2 text-muted-foreground">Update your name and review the mobile number linked to your account.</p><CustomerProfileForm initialName={customer.fullName} phone={customer.phone} /></main>;
}
