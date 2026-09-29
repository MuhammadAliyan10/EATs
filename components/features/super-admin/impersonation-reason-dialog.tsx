"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { impersonateTenantAdmin } from "@/server/actions/super-admin/users";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export function ImpersonationReasonDialog({ restaurantId, restaurantName, open, onOpenChange }: {
  restaurantId: string | null;
  restaurantName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const start = () => {
    if (!restaurantId || reason.trim().length < 8) return;
    startTransition(async () => {
      try {
        const result = await impersonateTenantAdmin(restaurantId, reason.trim());
        onOpenChange(false);
        setReason("");
        router.push(result.redirectTo);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not start support session.");
      }
    });
  };
  return <Dialog open={open} onOpenChange={(value) => { onOpenChange(value); if (!value) setReason(""); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Start audited support session</DialogTitle>
        <DialogDescription>You will enter {restaurantName} as its administrator. This session has full admin access and will be logged.</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="impersonation-reason">Support reason</Label>
        <Textarea id="impersonation-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} placeholder="Describe the support request or incident…" />
        <p className="text-xs text-muted-foreground">At least 8 characters. The reason is saved to the platform activity log.</p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
        <Button onClick={start} disabled={pending || reason.trim().length < 8}>{pending ? "Starting…" : "Start session"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
