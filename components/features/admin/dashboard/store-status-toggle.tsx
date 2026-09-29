"use client";

import { useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Store } from "lucide-react";
import { pauseStoreFor, toggleStoreStatus } from "@/server/actions/settings";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface StoreStatusToggleProps {
  initialStatus: boolean;
}

export function StoreStatusToggle({ initialStatus }: StoreStatusToggleProps) {
  const [isOpen, setIsOpen] = useState(initialStatus);
  const [isPending, startTransition] = useTransition();

  const handleToggle = (checked: boolean) => {
    setIsOpen(checked);
    startTransition(async () => {
      const result = await toggleStoreStatus(checked);
      if (result.success) {
        const effectiveStatus = result.isOpen ?? checked;
        setIsOpen(effectiveStatus);
        toast.success(effectiveStatus ? "Store is accepting orders." : checked ? "Manual opening saved, but scheduled hours or a pause still prevents orders." : "Store is closed to new orders.");
      } else {
        toast.error("Failed to update store status");
        setIsOpen(!checked);
      }
    });
  };

  const handlePause = (minutes: number) => startTransition(async () => {
    const result = await pauseStoreFor(minutes);
    if (result.success) {
      setIsOpen(false);
      toast.success(`New orders paused for ${minutes} minutes. They resume automatically.`);
    } else {
      toast.error(result.error);
    }
  });

  return (
    <div className={cn(
      "flex items-center justify-between p-4  border shadow-sm transition-colors",
      isOpen 
        ? "bg-primary/5 border-primary/20" 
        : "bg-destructive/5 border-destructive/20"
    )}>
      <div className="flex items-center gap-3">
        <div className={cn(
          "p-2  flex items-center justify-center",
          isOpen ? "bg-primary/20 text-primary" : "bg-destructive/20 text-destructive"
        )}>
          <Store className="h-5 w-5" />
        </div>
        <div>
          <h3 className={cn(
            "font-semibold text-sm",
            isOpen ? "text-primary" : "text-destructive"
          )}>
            {isOpen ? "Store is Accepting Orders" : "Store is Closed"}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isOpen 
              ? "Customers can browse and place new orders." 
              : "Checkout is disabled. Customers cannot place orders."}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        {isOpen && <div className="hidden sm:flex items-center gap-1">
          {[15, 30, 60].map((minutes) => <Button key={minutes} type="button" size="sm" variant="outline" disabled={isPending} onClick={() => handlePause(minutes)}>Pause {minutes}m</Button>)}
        </div>}
        <Label htmlFor="store-toggle" className="text-sm font-semibold cursor-pointer">
          {isOpen ? "Open" : "Closed"}
        </Label>
        <Switch
          id="store-toggle"
          checked={isOpen}
          onCheckedChange={handleToggle}
          disabled={isPending}
          className={cn(isOpen && "data-[state=checked]:bg-primary")}
        />
      </div>
    </div>
  );
}
