import type { Metadata } from "next";
import { SuperAdminSectionShell } from "@/app/super-admin/_components/section-shell";

export const metadata: Metadata = { title: "Failed Message Delivery" };

export default function FailedMessageDeliveryPage() {
  return <SuperAdminSectionShell title="Failed Message Delivery" description="Inspect failed outbound messages across restaurants." />;
}
