"use client";

import { useState, useTransition } from "react";
import { Bike, Circle, Phone, Car, Loader2, Plus, MessageCircle, Pencil, UserRoundX } from "lucide-react";
import { toast } from "sonner";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { useDebounce } from "use-debounce";
import { updateRiderStatus, toggleRiderActive, settleRiderCash, removeRider } from "@/server/actions/riders";
import { RiderDialogForm } from "./rider-dialog-form";
import { cn } from "@/lib/utils";
import { Banknote } from "lucide-react";
import type { RiderRecord } from "@/server/actions/riders";
import { useRouter } from "next/navigation";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type RiderData = RiderRecord;

const riderStatusConfig: Record<RiderData["displayStatus"], { label: string; className: string }> = {
  available: {
    label: "Available",
    className: "bg-green-50 text-green-700 border-green-200",
  },
  assigned: {
    label: "Order assigned",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  out_for_delivery: {
    label: "Out on delivery",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  offline: {
    label: "Offline",
    className: "bg-slate-50 text-slate-500 border-slate-200",
  },
};

export function RidersTable({ data }: { data: RiderData[] }) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch] = useDebounce(searchTerm, 300);
  const [isPending, startTransition] = useTransition();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingRider, setEditingRider] = useState<RiderData | null>(null);
  const [removeTarget, setRemoveTarget] = useState<RiderData | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState("active");

  const filtered = data.filter((r) => {
    const matchesSearch = r.name.toLowerCase().includes(debouncedSearch.toLowerCase()) || r.phone.includes(debouncedSearch);
    const matchesActive = activeFilter === "all" || (activeFilter === "active" ? r.isActive === true : r.isActive !== true);
    return matchesSearch && matchesActive;
  });

  const handleStatusChange = (riderId: string, status: "available" | "offline") => {
    setUpdatingId(riderId);
    startTransition(async () => {
      const res = await updateRiderStatus(riderId, status);
      if (res.success) {
        toast.success("Rider status updated");
        router.refresh();
      } else {
        toast.error(res.error || "Failed to update status");
      }
      setUpdatingId(null);
    });
  };

  const handleToggleActive = (userId: string, currentStatus: boolean) => {
    startTransition(async () => {
      const res = await toggleRiderActive(userId, !currentStatus);
      if (res.success) {
        toast.success(`Rider ${!currentStatus ? "activated" : "deactivated"}`);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to update rider");
      }
    });
  };

  const handleSettleCash = (userId: string) => {
    startTransition(async () => {
      const res = await settleRiderCash(userId);
      if (res.success) {
        toast.success("Cash settled successfully!");
        router.refresh();
      } else {
        toast.error(res.error || "Failed to settle cash.");
      }
    });
  };

  const handleRemove = () => {
    if (!removeTarget) return;
    const target = removeTarget;
    setRemovingId(target.id);
    startTransition(async () => {
      const res = await removeRider(target.id);
      setRemovingId(null);
      if (res.success) {
        toast.success(`${target.name} was removed from active riders`);
        setRemoveTarget(null);
        router.refresh();
      } else {
        toast.error(res.error || "Could not remove rider");
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name or phone..."
            className="pl-8 h-9"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto ml-auto">
          <p className="text-sm text-muted-foreground">
            {filtered.length} of {data.length} rider{data.length !== 1 ? "s" : ""}
          </p>
          <Select value={activeFilter} onValueChange={setActiveFilter}>
            <SelectTrigger className="h-9 w-[145px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active riders</SelectItem>
              <SelectItem value="inactive">Inactive riders</SelectItem>
              <SelectItem value="all">All riders</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={() => { setEditingRider(null); setIsDialogOpen(true); }} size="sm" className="gap-2">
            <Plus className="w-4 h-4" /> Add Rider
          </Button>
        </div>
      </div>

      <div className="border border-border/80 bg-card overflow-hidden shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent bg-muted/20 border-b border-border/60">
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Rider</TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Contact</TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Vehicle</TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</TableHead>
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Pending Cash</TableHead>
              <TableHead className="text-center text-xs font-semibold text-muted-foreground uppercase tracking-wide">Active</TableHead>
              <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-16">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <Bike className="w-10 h-10 opacity-20" />
                    <p className="font-semibold text-sm">No riders found</p>
                    <p className="text-xs opacity-70">
                      {data.length === 0
                        ? "No rider accounts exist yet. Create a user with the rider role."
                        : "No riders match these filters."}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((rider) => {
                const isThisUpdating = updatingId === rider.id;
                const statusCfg = riderStatusConfig[rider.displayStatus];
                return (
                  <TableRow
                    key={rider.id}
                    className={cn(
                      "border-b border-border/60 transition-colors",
                      isPending && "opacity-60"
                    )}
                  >
                    <TableCell>
                      <div className="font-semibold text-sm">{rider.name}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Phone className="w-3.5 h-3.5" />
                        <span>{rider.phone}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 ml-1 text-green-600 hover:text-green-700 hover:bg-green-50"
                          title="WhatsApp Rider"
                          onClick={() => {
                            const phone = rider.phone.replace(/[^0-9]/g, "");
                            window.open(`https://wa.me/${phone}`, "_blank");
                          }}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                      {rider.email && (
                        <div className="text-xs text-muted-foreground/60 mt-0.5">{rider.email}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      {rider.vehicleType || rider.vehiclePlate ? (
                        <div className="flex items-center gap-1.5 text-sm">
                          <Car className="w-3.5 h-3.5 text-muted-foreground" />
                          <span className="capitalize">{rider.vehicleType ?? "N/A"}</span>
                          {rider.vehiclePlate && (
                            <Badge variant="outline" className="text-xs font-mono ml-1">
                              {rider.vehiclePlate}
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Not set</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {isThisUpdating ? (
                          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                        ) : null}
                        {rider.displayStatus === "available" || rider.displayStatus === "offline" ? <Select
                          value={rider.displayStatus}
                          onValueChange={(value) => { if (value === "available" || value === "offline") handleStatusChange(rider.id, value); }}
                          disabled={isPending || !rider.isActive}
                        ><SelectTrigger className="h-8 w-[145px]"><SelectValue /></SelectTrigger><SelectContent>
                          <SelectItem value="available"><span className="flex items-center gap-2"><Circle className="h-2.5 w-2.5 fill-green-500 text-green-500" />Available</span></SelectItem>
                          <SelectItem value="offline"><span className="flex items-center gap-2"><Circle className="h-2.5 w-2.5 fill-slate-400 text-slate-400" />Offline</span></SelectItem>
                        </SelectContent></Select> : <Badge variant="outline" className={statusCfg.className}><Circle className="mr-2 h-2 w-2 fill-current" />{statusCfg.label}</Badge>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-2">
                        <span className={cn(
                          "font-bold text-sm",
                          rider.pendingCash > 0 ? "text-amber-500" : "text-emerald-500"
                        )}>
                          Rs. {rider.pendingCash}
                        </span>
                        {rider.pendingCash > 0 && (
                          <Button 
                            size="sm" 
                            variant="outline" 
                            className="h-6 text-[10px] px-2 border-amber-500 text-amber-500 hover:bg-amber-500 hover:text-white"
                            onClick={() => handleSettleCash(rider.id)}
                            disabled={isPending}
                          >
                            <Banknote className="w-3 h-3 mr-1" /> Settle
                          </Button>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <Switch
                        checked={rider.isActive ?? true}
                        onCheckedChange={() => handleToggleActive(rider.id, rider.isActive ?? true)}
                        disabled={isPending}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit rider" aria-label={`Edit ${rider.name}`} disabled={isPending} onClick={() => { setEditingRider(rider); setIsDialogOpen(true); }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {rider.isActive ? (
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" title="Remove rider" aria-label={`Remove ${rider.name}`} disabled={isPending} onClick={() => setRemoveTarget(rider)}>
                            <UserRoundX className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <RiderDialogForm key={editingRider?.id ?? "new-rider"} rider={editingRider ?? undefined} open={isDialogOpen} onOpenChange={(open) => { setIsDialogOpen(open); if (!open) setEditingRider(null); }} />
      <AlertDialog open={Boolean(removeTarget)} onOpenChange={(open) => { if (!open && !removingId) setRemoveTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeTarget?.name} from active riders?</AlertDialogTitle>
            <AlertDialogDescription>This revokes sign-in access and marks the rider offline. Their orders and audit history stay intact. You can reactivate them later from the Inactive riders filter.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(removingId)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(event) => { event.preventDefault(); handleRemove(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={Boolean(removingId)}>
              {removingId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserRoundX className="mr-2 h-4 w-4" />}
              Remove rider
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
