import { redirect } from "next/navigation";
import { CustomerInterestsForm, ResetCustomerInferredPreferencesButton } from "@/components/features/customer-auth/customer-account-forms";
import { getCustomerDiscoveryData } from "@/server/actions/customer-discovery";
import { CustomerAccountPageHeader } from "@/components/storefront/account/CustomerAccountPageHeader";

export default async function CustomerInterestsPage() {
  const data = await getCustomerDiscoveryData();
  if (!data.success) redirect("/account/login");
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8"><CustomerAccountPageHeader title="Your interests" description="Choose the food and flavors you want us to prioritize." /><CustomerInterestsForm tags={data.tags} initial={data.interests} /><ResetCustomerInferredPreferencesButton /></main>;
}
