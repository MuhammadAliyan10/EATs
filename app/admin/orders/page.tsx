import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { LiveOrdersBoard } from "@/components/features/admin/orders/kanban-board";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Orders",
};

export const dynamic = "force-dynamic";

export default async function LiveOrdersPage() {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "manager")) {
    return null;
  }

  return (
    <div className="h-full flex flex-col min-w-0 max-w-full">
      <LiveOrdersBoard role={session.role} restaurantId={session.restaurantId} />
    </div>
  );
}
