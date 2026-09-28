import type { Metadata } from "next";
import { DashboardClient } from "./_components/dashboard-client";

export const metadata: Metadata = {
  title: "Super Admin Dashboard",
};

export default function SuperAdminDashboard() {
  return <DashboardClient />;
}
