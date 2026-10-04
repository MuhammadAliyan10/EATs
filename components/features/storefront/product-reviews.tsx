"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Star, MessageSquare } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getEligibleItemReviewOrders, submitReview } from "@/server/actions/product";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const reviewSchema = z.object({
  orderItemId: z.string().uuid("Choose a completed order."),
  rating: z.number().min(1).max(5),
  comment: z.string().min(5, "Comment must be at least 5 characters"),
});

interface ProductReviewsProps {
  menuItemId: string;
  reviews: ProductReview[];
  averageRating: number;
  reviewCount: number;
}

interface ProductReview {
  id: string;
  customerName: string;
  rating: number;
  comment: string;
  createdAt: string | null;
}

export function ProductReviews({ menuItemId, reviews, reviewCount }: ProductReviewsProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [eligibleOrders, setEligibleOrders] = useState<{ orderItemId: string; orderId: string; restaurantName: string; createdAt: Date | null }[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);

  const form = useForm<z.infer<typeof reviewSchema>>({
    resolver: zodResolver(reviewSchema),
    defaultValues: {
      orderItemId: "",
      rating: 5,
      comment: "",
    },
  });

  async function onSubmit(values: z.infer<typeof reviewSchema>) {
    setIsSubmitting(true);
    const result = await submitReview(menuItemId, values);

    setIsSubmitting(false);

    if (result.success) {
      toast.success("Review submitted successfully!");
      form.reset();
    } else {
      toast.error(result.error || "Failed to submit review");
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full h-12 font-bold flex items-center justify-center gap-2 border-border/50 hover:bg-muted/50 mt-8">
          <MessageSquare className="w-4 h-4" />
          View {reviewCount} Reviews
        </Button>
      </DialogTrigger>
      
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto w-[90vw]" onOpenAutoFocus={() => {
        if (ordersLoading || eligibleOrders.length || ordersError) return;
        setOrdersLoading(true);
        void getEligibleItemReviewOrders(menuItemId).then((result) => {
          if (result.success) setEligibleOrders(result.orders);
          else {
            setOrdersError(result.error);
            setAuthRequired(result.reason === "unauthenticated");
          }
        }).catch(() => setOrdersError("Could not check your order history.")).finally(() => setOrdersLoading(false));
      }}>
        <DialogHeader>
          <DialogTitle className="text-xl font-heading font-black tracking-tight mb-2 text-foreground">Customer Reviews</DialogTitle>
        </DialogHeader>

      <Accordion type="single" collapsible className="w-full mb-6">
        <AccordionItem value="write-review" className="border border-border/50 bg-muted/10 px-4 data-[state=open]:bg-muted/30 transition-colors">
          <AccordionTrigger className="hover:no-underline font-semibold text-sm py-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              Write a Review
            </div>
          </AccordionTrigger>
          <AccordionContent>
            <div className="pb-4">
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <FormField
                    control={form.control}
                    name="rating"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-semibold">Rating</FormLabel>
                        <FormControl>
                          <div className="flex gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => field.onChange(star)}
                                className="focus:outline-none transition-transform hover:scale-110"
                              >
                                <Star
                                  className={`w-6 h-6 transition-colors ${
                                    star <= field.value ? "fill-amber-500 text-amber-500" : "fill-muted text-muted"
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                        </FormControl>
                        <FormMessage className="text-xs" />
                      </FormItem>
                    )}
                  />
                  <FormField control={form.control} name="orderItemId" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Completed order</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange} disabled={ordersLoading || eligibleOrders.length === 0}>
                        <FormControl><SelectTrigger className="h-10 w-full text-sm"><SelectValue placeholder={ordersLoading ? "Checking your orders…" : "Choose a completed order"} /></SelectTrigger></FormControl>
                        <SelectContent>{eligibleOrders.map((order) => <SelectItem key={order.orderItemId} value={order.orderItemId}>{order.restaurantName} · {order.orderId}</SelectItem>)}</SelectContent>
                      </Select>
                      {ordersError ? <div className="space-y-2"><p className="text-sm text-destructive">{ordersError}</p>{authRequired ? <Button asChild type="button" size="sm" variant="outline"><Link href="/account/login">Sign in</Link></Button> : null}</div> : null}
                      {!ordersLoading && !ordersError && !eligibleOrders.length ? <p className="text-sm text-muted-foreground">Complete an order that includes this item. It will appear here when it is eligible for review.</p> : null}
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )} />
                  <FormField
                    control={form.control}
                    name="comment"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-semibold">Review Comment</FormLabel>
                        <FormControl>
                          <Textarea 
                            placeholder="What did you think about this item?" 
                            className="resize-none h-24 text-sm bg-background border-border/50 focus-visible:ring-primary/20"
                            {...field} 
                          />
                        </FormControl>
                        <FormMessage className="text-xs" />
                      </FormItem>
                    )}
                  />
                  <Button type="submit" size="sm" disabled={isSubmitting || !eligibleOrders.length} className="w-full font-bold h-10 text-sm">
                    {isSubmitting ? "Submitting..." : "Submit Review"}
                  </Button>
                </form>
              </Form>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <div className="space-y-3">
        {reviews.length === 0 ? (
          <div className="text-center py-8 bg-muted/30 border border-border/50 shadow-sm">
            <p className="text-sm text-muted-foreground font-light">No reviews yet.</p>
          </div>
        ) : (
          reviews.map((review) => (
            <div key={review.id} className="bg-muted/30 border border-border/50 p-3 transition-all shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h4 className="font-bold text-sm text-foreground">{review.customerName}</h4>
                <div className="flex flex-col items-end">
                  <div className="flex items-center gap-0.5 text-amber-500">
                    {[...Array(5)].map((_, i) => (
                      <Star
                        key={i}
                        className={`w-3 h-3 ${i < review.rating ? "fill-current" : "fill-muted text-muted/30"}`}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] text-muted-foreground font-medium mt-0.5">
                    {review.createdAt ? new Date(review.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : "Date unavailable"}
                  </span>
                </div>
              </div>
              <p className="text-foreground/90 text-sm leading-relaxed">
                {review.comment}
              </p>
            </div>
          ))
        )}
      </div>
      </DialogContent>
    </Dialog>
  );
}
