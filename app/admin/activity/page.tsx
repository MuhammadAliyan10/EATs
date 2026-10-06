import type { Metadata } from "next";
import { getActivityLogs } from "@/server/actions/activity";
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { ActivityTable } from "@/components/features/admin/activity/activity-table";
import { PageHeader } from "@/components/shared/page-header";
import { ShieldAlert } from "lucide-react";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Activity",
};

export const dynamic = "force-dynamic";

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await verifySessionOrRedirect(["admin"]);

  // STRICT DIRECTIVE: Only root admin can view the activity log
  if (session.role !== "admin") redirect("/admin/dashboard");

  const resolvedParams = await searchParams;
  const page = typeof resolvedParams.page === "string" ? parseInt(resolvedParams.page, 10) : 1;
  const validPage = isNaN(page) || page < 1 ? 1 : page;

  const res = await getActivityLogs(validPage, 20);
  const pageHeader = (
    <PageHeader
      heading="System Audit Log"
      description={
        <span className="flex items-start gap-1.5">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span>Recorded actions by this restaurant’s staff. System or guest events, and actions by deleted accounts, may not appear.</span>
        </span>
      }
    />
  );

  if (!res.success || !res.data) {
    return (
      <div className="space-y-6">
        {pageHeader}
        <div className="flex h-[50vh] items-center justify-center">
          <p className="font-medium text-destructive">{res.error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {pageHeader}
      <ActivityTable data={res.data.logs} pagination={res.data.pagination} />
    </div>
  );
}
