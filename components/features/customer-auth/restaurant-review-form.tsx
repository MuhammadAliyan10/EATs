"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { submitRestaurantReview } from "@/server/actions/product";

export function RestaurantReviewForm({ orderId, restaurantId, restaurantName }: { orderId: string; restaurantId: string; restaurantName: string }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      const result = await submitRestaurantReview({ orderId, restaurantId, rating, comment });
      if (!result.success) { toast.error(result.error); return; }
      toast.success("Thanks for reviewing this restaurant.");
      setOpen(false);
    } catch {
      toast.error("Could not submit your review. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" variant="outline" size="sm">Rate dine-in experience</Button></DialogTrigger>
    <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl">
      <DialogHeader><DialogTitle>Rate your dine-in at {restaurantName}</DialogTitle></DialogHeader>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Your rating</legend>
        <div className="flex gap-1" role="group" aria-label="Choose a rating from one to five stars">
          {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" aria-label={`${value} star${value === 1 ? "" : "s"}`} aria-pressed={rating === value} onClick={() => setRating(value)} className="rounded p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Star className={`size-7 ${value <= rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground"}`} /></button>)}
        </div>
      </fieldset>
      <div className="space-y-2"><label htmlFor={`restaurant-review-${orderId}`} className="text-sm font-medium">Comment <span className="font-normal text-muted-foreground">(optional)</span></label><Textarea id={`restaurant-review-${orderId}`} value={comment} maxLength={2000} onChange={(event) => setComment(event.target.value)} placeholder="How was your experience?" className="min-h-24 resize-y" /></div>
      <Button type="button" onClick={() => void submit()} disabled={busy} className="w-full bg-primary text-white hover:bg-primary/90">{busy ? "Submitting…" : "Submit review"}</Button>
    </DialogContent>
  </Dialog>;
}
