import type { Metadata } from "next";
import { getSuperAdminTrafficReport } from "@/server/actions/analytics-reports";
import { SuperAdminTrafficClient } from "./_components/super-admin-traffic-client";

export const metadata: Metadata = { title: "Traffic & Growth" };
function dateKey(date: Date) { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(date); }

export default async function SuperAdminTrafficPage() {
  const to = dateKey(new Date());
  const fromDate = new Date(`${to}T12:00:00+05:00`); fromDate.setDate(fromDate.getDate() - 29);
  const from = dateKey(fromDate);
  const report = await getSuperAdminTrafficReport({ from, to });
  return <SuperAdminTrafficClient initialReport={report} />;
}
