import { redirect } from "next/navigation";
import { CustomerInterestsForm, ResetCustomerInferredPreferencesButton } from "@/components/features/customer-auth/customer-account-forms";
import { getCustomerDiscoveryData } from "@/server/actions/customer-discovery";

export default async function CustomerInterestsPage() {
  const data = await getCustomerDiscoveryData();
  if (!data.success) redirect("/account/login");
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8"><p className="text-sm font-semibold text-primary">Your account</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Your interests</h1><p className="mb-7 mt-2 text-muted-foreground">Choose the food and flavors you want us to prioritize.</p><CustomerInterestsForm tags={data.tags} initial={data.interests} /><ResetCustomerInferredPreferencesButton /></main>;
}
