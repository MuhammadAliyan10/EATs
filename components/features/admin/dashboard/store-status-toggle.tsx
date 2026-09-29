"use client";

import { useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Store } from "lucide-react";
import { pauseStoreFor, toggleStoreStatus } from "@/server/actions/settings";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface StoreStatusToggleProps {
  initialStatus: boolean;
  editable?: boolean;
}

export function StoreStatusToggle({ initialStatus, editable = true }: StoreStatusToggleProps) {
  const [isOpen, setIsOpen] = useState(initialStatus);
  const [isPending, startTransition] = useTransition();
  const [pauseChoice, setPauseChoice] = useState("");

  const handleToggle = (checked: boolean) => {
    const previousStatus = isOpen;
    setIsOpen(checked);
    startTransition(async () => {
      try {
        const result = await toggleStoreStatus(checked);
        if (result.success) {
          const effectiveStatus = result.isOpen ?? checked;
          setIsOpen(effectiveStatus);
          if (checked && !effectiveStatus) {
            toast.warning("Manual opening saved, but scheduled hours or a pause still prevents orders.");
          } else {
            toast.success(effectiveStatus ? "Store is accepting orders." : "Store is closed to new orders.");
          }
        } else {
          toast.error(result.error || "Failed to update store status.");
          setIsOpen(previousStatus);
        }
      } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : "Could not update store status.");
        setIsOpen(previousStatus);
      }
    });
  };

  const handlePause = (minutes: number) => {
    setPauseChoice(String(minutes));
    startTransition(async () => {
      try {
        const result = await pauseStoreFor(minutes);
        if (result.success) {
          setIsOpen(false);
          toast.success(`New orders paused for ${minutes} minutes. They resume automatically.`);
        } else {
          toast.error(result.error);
        }
      } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : "Could not pause new orders.");
      } finally {
        setPauseChoice("");
      }
    });
  };

  return (
    <div className={cn(
      "flex min-h-[76px] items-center justify-between gap-3 border px-3 py-2.5 shadow-sm transition-colors sm:px-4",
      isOpen 
        ? "bg-primary/5 border-primary/20" 
        : "bg-destructive/5 border-destructive/20"
    )}>
      <div className="flex min-w-0 items-center gap-2.5">
        <div className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
          isOpen ? "bg-primary/20 text-primary" : "bg-destructive/20 text-destructive"
        )}>
          <Store className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h3 className={cn(
            "truncate text-sm font-semibold",
            isOpen ? "text-primary" : "text-destructive"
          )}>
            {isOpen ? "Taking orders" : "Store closed"}
          </h3>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {isOpen ? "Customers can place orders" : "New orders are paused"}
          </p>
        </div>
      </div>
      {editable ? <div className="flex shrink-0 items-center gap-2">
        {isOpen && <Select value={pauseChoice} onValueChange={(value) => handlePause(Number(value))} disabled={isPending}>
          <SelectTrigger aria-label="Pause new orders" className="h-8 w-[86px] px-2 text-xs"><SelectValue placeholder="Pause" /></SelectTrigger>
          <SelectContent align="end"><SelectItem value="10">10 min</SelectItem><SelectItem value="30">30 min</SelectItem></SelectContent>
        </Select>}
        <Label htmlFor="store-toggle" className="sr-only">Accepting orders</Label>
        <Switch id="store-toggle" checked={isOpen} onCheckedChange={handleToggle} disabled={isPending} className={cn(isOpen && "data-[state=checked]:bg-primary")} />
      </div> : <Badge variant="outline" className="shrink-0">View only</Badge>}
    </div>
  );
}
