import type { Metadata } from "next";
import { SuperAdminSectionShell } from "@/app/super-admin/_components/section-shell";

export const metadata: Metadata = { title: "Platform Orders" };

export default function PlatformOrdersPage() {
  return <SuperAdminSectionShell title="Platform Orders" description="Review orders across all restaurants." />;
}
