import type { Metadata } from "next";
// app/admin/deals/page.tsx
import { getAllDeals } from "@/server/actions/deals";
import { getDealMenuOptions } from "@/server/actions/storefront";
import { DealsAdmin } from "@/components/features/admin/deals/deals-admin";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Deals",
};

export const dynamic = "force-dynamic";

export default async function AdminDealsPage() {
  await requireAdmin();
  
  const [dealsRes, menuRes] = await Promise.all([
    getAllDeals(), 
    getDealMenuOptions()
  ]);

  const categories = menuRes.success && menuRes.data ? menuRes.data : [];
  
  const menuItems = categories.flatMap((cat) =>
    cat.items.map((item) => ({
      id: item.id, 
      name: item.name, 
      basePrice: item.basePrice,
      categoryId: cat.id,
      variants: item.variants || [],
    }))
  );

  return (
    <div className="space-y-6">
      <DealsAdmin initialDeals={dealsRes.data || []} menuItems={menuItems} categories={categories} />
    </div>
  );
}
