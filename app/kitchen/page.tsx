import type { Metadata } from "next";
import { KitchenOrdersBoard } from "@/components/features/admin/orders/kitchen-board";

export const metadata: Metadata = {
  title: "Kitchen Dashboard",
};

export default function KitchenPage() {
  return <KitchenOrdersBoard />;
}
