import { redirect } from "next/navigation";
import { CustomerAddressManager } from "@/components/features/customer-auth/customer-account-forms";
import { db } from "@/database/db";
import { cities } from "@/database/schema";
import { getCustomerDiscoveryData } from "@/server/actions/customer-discovery";
import { asc, eq } from "drizzle-orm";
import { CustomerAccountPageHeader } from "@/components/storefront/account/CustomerAccountPageHeader";

export default async function CustomerAddressesPage() {
  const [data, cityOptions] = await Promise.all([getCustomerDiscoveryData(), db.select({ slug: cities.slug, name: cities.name }).from(cities).where(eq(cities.isActive, true)).orderBy(asc(cities.name))]);
  if (!data.success) redirect("/account/login");
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8"><CustomerAccountPageHeader title="Saved addresses" description="Manage delivery addresses and choose the default used to prefill checkout." /><CustomerAddressManager addresses={data.addresses} cities={cityOptions} /></main>;
}
