"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { submitReview } from "@/server/actions/product";

export function OrderItemReviewAction({
  menuItemId,
  orderItemId,
  itemName,
  initialReview,
}: {
  menuItemId: string;
  orderItemId: string;
  itemName: string;
  initialReview?: { rating: number; comment: string | null };
}) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(initialReview?.rating ?? 5);
  const [comment, setComment] = useState(initialReview?.comment ?? "");
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    try {
      const result = await submitReview(menuItemId, { orderItemId, rating, comment });
      if (!result.success) { toast.error(result.error); return; }
      toast.success("Your verified rating has been saved.");
      setOpen(false);
    } catch {
      toast.error("Could not save your rating. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
      {initialReview ? "Edit rating" : "Rate item"}
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl">
        <DialogHeader><DialogTitle>{initialReview ? `Edit your rating for ${itemName}` : `Rate ${itemName}`}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Verified from your completed Eats order. Written feedback is optional.</p>
        <div className="space-y-2"><p className="text-sm font-medium">Your rating</p><div className="flex gap-1" role="radiogroup" aria-label="Choose a rating from one to five stars">
          {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" role="radio" aria-checked={rating === value} aria-label={`${value} ${value === 1 ? "star" : "stars"}`} onClick={() => setRating(value)} className="rounded p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Star className={`size-7 ${value <= rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground"}`} /></button>)}
        </div></div>
        <label className="space-y-2 text-sm font-medium">Feedback <span className="font-normal text-muted-foreground">(optional)</span><Textarea value={comment} onChange={(event) => setComment(event.target.value.slice(0, 2000))} maxLength={2000} rows={4} placeholder="What did you think?" /></label>
        <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="button" disabled={pending} onClick={() => void save()}>{pending ? "Saving…" : initialReview ? "Update rating" : "Save rating"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
