"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronLeft, ChevronRight, Flag, RefreshCw } from "lucide-react";
import { getReviewReports, moderateReportedReview } from "@/server/actions/super-admin/reviews";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

const reasonLabels: Record<string, string> = {
  privacy: "Privacy concern",
  harassment: "Harassment or abuse",
  irrelevant: "Not about the item or experience",
  suspected_fraud: "Suspected fraud",
  other: "Other concern",
};

export function ReviewModerationClient() {
  const [page, setPage] = useState(1);
  const router = useRouter();
  const query = useQuery({ queryKey: ["super-admin", "review-reports", page], queryFn: () => getReviewReports(page) });

  return <div className="space-y-6 p-4 md:p-8">
    <PageHeader heading="Review moderation" description="Review reports from restaurant teams and take a recorded moderation action." />
    <Card><CardContent className="flex items-start gap-3 p-4 text-sm text-muted-foreground"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /><p>Flagging keeps a review visible. Hiding removes it from public review lists and rating calculations. Restore returns a hidden review to public use. Each action requires a reason and is recorded for audit.</p></CardContent></Card>
    {query.isLoading ? <p className="text-sm text-muted-foreground">Loading review reports…</p> : query.isError ? <Card><CardContent className="flex items-center justify-between gap-4 p-6"><p className="text-sm text-destructive">Could not load reports. Refresh to retry.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw className="mr-2 size-4" />Retry</Button></CardContent></Card> : query.data?.rows.length ? <div className="space-y-4">
      {query.data.rows.map((report) => <ReportCard key={report.id} report={report} onDone={async () => { await query.refetch(); router.refresh(); }} />)}
    </div> : <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground"><Flag className="size-8 opacity-50" /><p>No review reports yet.</p></CardContent></Card>}
    {query.data && query.data.total > query.data.pageSize && <div className="flex items-center justify-end gap-3"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}><ChevronLeft className="mr-1 size-4" />Previous</Button><span className="text-sm text-muted-foreground">Page {page} · {query.data.total} reports</span><Button variant="outline" size="sm" disabled={page * query.data.pageSize >= query.data.total} onClick={() => setPage((n) => n + 1)}>Next<ChevronRight className="ml-1 size-4" /></Button></div>}
  </div>;
}

type Report = Awaited<ReturnType<typeof getReviewReports>>["rows"][number];

function ReportCard({ report, onDone }: { report: Report; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const act = async (action: "flagged" | "hidden" | "restored" | "dismissed") => {
    setPending(true);
    try {
      const result = await moderateReportedReview({ reportId: report.id, action, reason });
      if (!result.success) { toast.error(result.error); return; }
      toast.success(action === "dismissed" ? "Report dismissed." : `Review ${action}.`);
      setReason("");
      await onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Moderation action failed.");
    } finally { setPending(false); }
  };
  const canAct = report.status !== "dismissed";

  return <Card>
    <CardHeader className="border-b">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-base">{report.itemName} · {report.restaurantName}</CardTitle><p className="mt-1 text-sm text-muted-foreground">Reported by {report.reporterName} · {new Date(report.reportedAt).toLocaleString()}</p></div><Badge variant={report.status === "open" ? "destructive" : "secondary"}>{report.status}</Badge></div>
    </CardHeader>
    <CardContent className="space-y-3 pt-4">
      <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{reasonLabels[report.reportReason] ?? "Other concern"}</Badge><Badge variant="outline">{report.rating} / 5 stars</Badge><span className="text-xs text-muted-foreground">Review by {report.customerName}</span></div>
      {report.comment ? <blockquote className="border-l-2 pl-3 text-sm">{report.comment}</blockquote> : <p className="text-sm italic text-muted-foreground">No review comment.</p>}
      {report.details ? <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Report details: </span>{report.details}</p> : null}
      {canAct && <><Textarea value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} placeholder="Required moderation reason (5–500 characters)" aria-label="Moderation reason" />
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={pending || reason.trim().length < 5} onClick={() => void act("flagged")}>Flag, keep visible</Button><Button size="sm" variant="destructive" disabled={pending || reason.trim().length < 5} onClick={() => void act("hidden")}>Hide review</Button><Button size="sm" variant="outline" disabled={pending || reason.trim().length < 5} onClick={() => void act("restored")}>Restore review</Button><Button size="sm" variant="ghost" disabled={pending || reason.trim().length < 5} onClick={() => void act("dismissed")}>Dismiss report</Button></div>
      </>}
    </CardContent>
  </Card>;
}
