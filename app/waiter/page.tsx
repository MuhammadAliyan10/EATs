import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Waiter Dashboard",
};

export default function WaiterPage() {
  notFound();
}
