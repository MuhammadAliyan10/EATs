import type { Metadata } from "next";
import { UsersClient } from "./_components/users-client";

export const metadata: Metadata = {
  title: "Users & Access",
};

export default async function PlatformUsersPage({ searchParams }: { searchParams: Promise<{ restaurantId?: string }> }) {
  const { restaurantId } = await searchParams;
  const initialTenantFilter = restaurantId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(restaurantId) ? restaurantId : "all";
  return <UsersClient initialTenantFilter={initialTenantFilter} />;
}
