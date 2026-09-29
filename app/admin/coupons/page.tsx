import type { Metadata } from "next";
// app/admin/coupons/page.tsx
import { getCouponMenuItems, listCoupons } from "@/server/actions/coupons";
import { CouponsAdmin } from "@/components/features/admin/coupons/coupons-admin";
import { PageHeader } from "@/components/shared/page-header";

export const metadata: Metadata = {
  title: "Coupons",
};

export const dynamic = "force-dynamic";

export default async function AdminCouponsPage({ searchParams }: PageProps<"/admin/coupons">) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const search = typeof params.search === "string" ? params.search.slice(0, 80) : "";
  const [couponsRes, menuItems] = await Promise.all([listCoupons({ page, pageSize: 25, search }), getCouponMenuItems()]);
  return (
    <div className="space-y-6">
      <PageHeader
        heading="Coupons"
        description="Create and manage discount coupon codes."
      />

      <div className="mt-8">
        <CouponsAdmin key={`${couponsRes.success ? couponsRes.page ?? page : page}:${search}`} initialCoupons={couponsRes.success ? couponsRes.data ?? [] : []} menuItems={menuItems} totalCount={couponsRes.success ? couponsRes.total ?? 0 : 0} page={couponsRes.success ? couponsRes.page ?? page : page} search={search} />
      </div>
    </div>
  );
}
