import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { ReviewInbox } from "@/components/features/admin/customers/review-inbox";
import { requireManagerPermission } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Customer Feedback" };
export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  await requireManagerPermission("menu", "read");
  return <div className="space-y-6"><PageHeader heading="Customer Feedback" description="Read and respond to restaurant reviews." /><ReviewInbox /></div>;
}
