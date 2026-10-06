"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Loader2, RotateCw } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getFailedMessages, retryFailedMessage } from "@/server/actions/super-admin/failed-messages";

export function FailedMessagesClient() {
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["super-admin", "failed-messages", page], queryFn: () => getFailedMessages(page), staleTime: 30_000, refetchOnWindowFocus: false });
  const retry = useMutation({ mutationFn: retryFailedMessage, onSuccess: async () => { toast.success("Message queued for retry."); await queryClient.invalidateQueries({ queryKey: ["super-admin", "failed-messages"] }); }, onError: (error: Error) => toast.error(error.message || "Could not retry message.") });
  const data = query.data;

  return <div className="space-y-6">
    <PageHeader heading="Failed Message Delivery" description="Review a bounded list of failed restaurant messages and safely retry eligible deliveries." />
    {query.isError ? <Card><CardContent className="p-8 text-center"><p className="font-medium">Failed message records could not be loaded.</p><Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>Retry</Button></CardContent></Card> : <Card><CardContent className="p-0">
      {query.isLoading ? <div className="p-8 text-sm text-muted-foreground">Loading failed messages…</div> : data?.rows.length ? <div className="divide-y">
        {data.rows.map((row) => <article key={row.id} className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{row.kind} · {row.destination}</h2><span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">Failed</span></div>
            <p className="mt-1 text-sm text-muted-foreground">{row.restaurantName} · {new Date(row.createdAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })} · {row.attempts}/5 attempts</p>
            <p className="mt-2 flex items-start gap-2 break-words text-sm text-muted-foreground"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />{row.lastError}</p>
          </div>
          <Button disabled={!row.canRetry || retry.isPending} variant="outline" onClick={() => retry.mutate(row.id)}>{retry.isPending ? <Loader2 className="mr-2 size-4 animate-spin" /> : <RotateCw className="mr-2 size-4" />}{row.canRetry ? "Retry" : "Retry limit reached"}</Button>
        </article>)}
      </div> : <div className="p-10 text-center text-sm text-muted-foreground">No failed messages.</div>}
      {data && data.total > data.pageSize && <div className="flex items-center justify-between border-t p-3 text-sm"><span>{data.total.toLocaleString()} failed messages · page {page} of {Math.ceil(data.total / data.pageSize)}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button variant="outline" size="sm" disabled={page >= Math.ceil(data.total / data.pageSize)} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>}
    </CardContent></Card>}
  </div>;
}
