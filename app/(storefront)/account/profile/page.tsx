import { redirect } from "next/navigation";
import { CustomerProfileForm } from "@/components/features/customer-auth/customer-account-forms";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { CustomerAccountPageHeader } from "@/components/storefront/account/CustomerAccountPageHeader";
import { Card, CardContent } from "@/components/ui/card";

export default async function CustomerProfilePage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/account/login");
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
    <CustomerAccountPageHeader title="Profile" description="Update your name and review the mobile number linked to your account." />
    <Card className="max-w-2xl rounded-xl py-0 shadow-none">
      <CardContent className="p-4 sm:p-6">
        <CustomerProfileForm initialName={customer.fullName} phone={customer.phone} />
      </CardContent>
    </Card>
  </main>;
}
