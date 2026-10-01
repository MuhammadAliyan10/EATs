import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardClient, DashboardSkeleton } from "./_components/dashboard-client";
import { getDashboardMetrics } from "@/server/actions/super-admin";

export const metadata: Metadata = {
  title: "Super Admin Overview",
};

export default function SuperAdminDashboard() {
  return <Suspense fallback={<DashboardSkeleton />}><SuperAdminOverview /></Suspense>;
}

async function SuperAdminOverview() {
  const initialData = await getDashboardMetrics();
  return <DashboardClient initialData={initialData} />;
}
