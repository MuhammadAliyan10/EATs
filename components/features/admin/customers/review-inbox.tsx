"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquareText, Star, Send, ChevronLeft, ChevronRight } from "lucide-react";
import { getRestaurantReviews, respondToReview, type RestaurantReview } from "@/server/actions/reviews";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { format } from "date-fns";
import { useTenant } from "@/components/providers/tenant-provider";
import { adminQueryKeys } from "@/lib/admin-query-keys";

export function ReviewInbox() {
  const [page, setPage] = useState(1);
  const [unansweredOnly, setUnansweredOnly] = useState(false);
  const queryClient = useQueryClient();
  const { restaurantId } = useTenant();
  const { data, isLoading, isError, error } = useQuery({
    queryKey: adminQueryKeys.reviews(restaurantId, unansweredOnly, page),
    queryFn: () => getRestaurantReviews(page, unansweredOnly),
    enabled: Boolean(restaurantId),
  });

  if (isLoading) return <div className="space-y-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-44 w-full" />)}</div>;
  if (isError) return <p className="text-sm text-destructive">{error instanceof Error ? error.message : "Could not load reviews."}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">No review data is available.</p>;
  if (!data.success) return <p className="text-sm text-destructive">{data.error}</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Latest customer feedback</h2>
          <p className="text-sm text-muted-foreground">Respond to feedback for this restaurant’s menu items.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={data.unansweredTotal ? "destructive" : "secondary"}>{data.unansweredTotal} needs a reply</Badge>
          <Badge variant="outline">Average {data.averageRating.toFixed(1)} / 5</Badge>
        </div>
      </div>
      <div className="flex gap-2 border-b pb-2">
        <Button size="sm" variant={!unansweredOnly ? "default" : "ghost"} onClick={() => { setUnansweredOnly(false); setPage(1); }}>All feedback</Button>
        <Button size="sm" variant={unansweredOnly ? "default" : "ghost"} onClick={() => { setUnansweredOnly(true); setPage(1); }}>Needs reply</Button>
      </div>
      {data.data.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground"><MessageSquareText className="h-8 w-8 opacity-50" /><p>No reviews yet.</p></CardContent></Card>
      ) : data.data.map((review) => <ReviewCard key={review.id} review={review} onSaved={async () => {
        await queryClient.invalidateQueries({ queryKey: adminQueryKeys.reviewsRoot(restaurantId) });
      }} />)}
      {data.pageCount > 1 && <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
        <span className="text-sm text-muted-foreground">Page {page} of {data.pageCount}</span>
        <Button variant="outline" size="sm" disabled={page >= data.pageCount} onClick={() => setPage((current) => current + 1)}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
      </div>}
    </div>
  );
}

function ReviewCard({ review, onSaved }: { review: RestaurantReview; onSaved: () => Promise<void> }) {
  const [response, setResponse] = useState(review.adminResponse ?? "");
  const [pending, setPending] = useState(false);
  const submit = async () => {
    setPending(true);
    try {
      const result = await respondToReview(review.id, response);
      if (!result.success) { toast.error(result.error); return; }
      toast.success("Response saved.");
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save response.");
    } finally { setPending(false); }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">{review.menuItemName}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">{review.customerName}{review.createdAt ? ` · ${format(new Date(review.createdAt), "MMM d, yyyy")}` : ""}</p>
          </div>
          <div className="flex items-center gap-1" aria-label={`${review.rating} out of 5 stars`}>
            {Array.from({ length: 5 }, (_, index) => <Star key={index} className={`h-4 w-4 ${index < review.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`} />)}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {review.comment && <p className="whitespace-pre-wrap text-sm">{review.comment}</p>}
        <Textarea value={response} maxLength={2000} onChange={(event) => setResponse(event.target.value)} placeholder="Write a public response…" aria-label="Response to customer review" />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">{response.length}/2000 characters</span>
          <Button onClick={submit} disabled={pending || !response.trim()} size="sm"><Send className="mr-2 h-4 w-4" />{pending ? "Saving…" : review.adminResponse ? "Update response" : "Reply publicly"}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
