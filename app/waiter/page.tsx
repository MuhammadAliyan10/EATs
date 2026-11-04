import type { Metadata } from "next";
import { WaiterBoard } from "@/components/features/waiter/waiter-board";

export const metadata: Metadata = {
  title: "Waiter Dashboard",
};

export default function WaiterPage() {
  return <WaiterBoard />;
}
