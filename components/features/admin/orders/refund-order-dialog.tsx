"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { refundPaidOrder } from "@/server/actions/finance";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type RefundOrderDialogProps = {
  orderId: string;
  paymentStatus: string;
  paidAmount: number;
  refundedAmount: number;
  refundableAmount: number;
};

const money = (amount: number) => `Rs. ${amount.toLocaleString()}`;

export function RefundOrderDialog({ orderId, paymentStatus, paidAmount, refundedAmount, refundableAmount }: RefundOrderDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const requestId = useRef<string | null>(null);
  const alreadyRefunded = refundedAmount > 0;
  const eligible = paymentStatus === "paid" && paidAmount > 0 && refundableAmount > 0 && !alreadyRefunded;

  if (!eligible) return null;

  function submitRefund() {
    if (!reason.trim()) return;
    const stableRequestId = requestId.current ?? crypto.randomUUID();
    requestId.current = stableRequestId;
    startTransition(async () => {
      try {
        const result = await refundPaidOrder(orderId, stableRequestId, reason);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        requestId.current = null;
        toast.success("Full refund recorded. You can now cancel this order if needed.");
        setOpen(false);
        setReason("");
        router.refresh();
      } catch {
        toast.error("Could not confirm the refund. Retry with the same request still open.");
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" className="gap-2"><RotateCcw className="size-4" />Refund</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Record a full refund?</AlertDialogTitle>
          <AlertDialogDescription>
            This records that the restaurant processed the refund. Eats will not send money through a payment provider.
            Partial refunds are not supported.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-3 rounded-md border bg-muted/30 p-4 text-sm">
          <div className="flex justify-between gap-4"><span className="text-muted-foreground">Amount paid</span><strong>{money(paidAmount)}</strong></div>
          <div className="flex justify-between gap-4"><span className="text-muted-foreground">Already refunded</span><strong>{money(refundedAmount)}</strong></div>
          <div className="flex justify-between gap-4 border-t pt-3"><span className="font-medium">Full refund amount</span><strong>{money(refundableAmount)}</strong></div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`refund-reason-${orderId}`}>Reason</Label>
          <Textarea id={`refund-reason-${orderId}`} maxLength={255} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why is the order being refunded?" />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Keep payment</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending || !reason.trim()}
            onClick={(event) => { event.preventDefault(); submitRefund(); }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {pending && <Loader2 className="mr-2 size-4 animate-spin" />}
            Confirm full refund
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
