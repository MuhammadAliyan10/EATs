// components/features/admin/finance/register-close.tsx
"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import {
  Banknote,
  Smartphone,
  Bike,
  Users,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Wallet,
  CreditCard,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { markOrderPaid, closeRegister } from "@/server/actions/finance";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type {
  RegisterCloseData,
  RiderCashEntry,
  WaiterCashEntry,
} from "@/server/actions/finance";

// ─── Payment method colour map ────────────────────────────────────────────────
const METHOD_COLORS: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  Cash:      { bg: "bg-emerald-50",  text: "text-emerald-700",  border: "border-emerald-200", dot: "bg-emerald-500"  },
  COD:       { bg: "bg-emerald-50",  text: "text-emerald-700",  border: "border-emerald-200", dot: "bg-emerald-500"  },
  JazzCash:  { bg: "bg-violet-50",   text: "text-violet-700",   border: "border-violet-200",  dot: "bg-violet-500"   },
  EasyPaisa: { bg: "bg-teal-50",     text: "text-teal-700",     border: "border-teal-200",    dot: "bg-teal-500"     },
  Card:      { bg: "bg-blue-50",     text: "text-blue-700",     border: "border-blue-200",    dot: "bg-blue-500"     },
  Bank:      { bg: "bg-indigo-50",   text: "text-indigo-700",   border: "border-indigo-200",  dot: "bg-indigo-500"   },
};

function methodCls(method: string) {
  return METHOD_COLORS[method] ?? { bg: "bg-zinc-50", text: "text-zinc-700", border: "border-zinc-200", dot: "bg-zinc-500" };
}

// ─── Reusable: collapsible section wrapper ────────────────────────────────────
function Section({
  title,
  subtitle,
  amount,
  icon: Icon,
  variant = "default",
  children,
  defaultOpen = false,
  collapsible = false,
  badge,
}: {
  title: string;
  subtitle?: string;
  amount?: number;
  icon: React.ComponentType<{ className?: string }>;
  variant?: "default" | "success" | "warning" | "danger";
  children?: React.ReactNode;
  defaultOpen?: boolean;
  collapsible?: boolean;
  badge?: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  const variantStyles = {
    default: { wrap: "border-border bg-card",           icon: "bg-primary/10 text-primary",        amount: "text-foreground"    },
    success: { wrap: "border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/10", icon: "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-400", amount: "text-emerald-700 dark:text-emerald-400" },
    warning: { wrap: "border-amber-200 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/10",   icon: "bg-amber-100 text-amber-600 dark:bg-amber-900/50 dark:text-amber-400",   amount: "text-amber-700 dark:text-amber-400"   },
    danger:  { wrap: "border-rose-200 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/10",     icon: "bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-400",     amount: "text-rose-700 dark:text-rose-400"     },
  };
  const s = variantStyles[variant];

  return (
    <div className={cn("border overflow-hidden", s.wrap)}>
      <button
        type="button"
        className={cn(
          "w-full flex items-center justify-between px-5 py-4 text-left transition-colors",
          collapsible ? "hover:bg-black/[0.03] dark:hover:bg-white/[0.03] cursor-pointer" : "cursor-default"
        )}
        onClick={() => collapsible && setOpen(o => !o)}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={cn("p-2 shrink-0", s.icon)}>
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-bold text-sm">{title}</p>
              {badge}
            </div>
            {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 ml-4">
          {amount !== undefined && (
            <span className={cn("text-xl font-black tabular-nums", s.amount)}>
              Rs.&nbsp;{amount.toLocaleString()}
            </span>
          )}
          {collapsible && (
            open
              ? <ChevronUp className="w-4 h-4 text-muted-foreground" />
              : <ChevronDown className="w-4 h-4 text-muted-foreground" />
          )}
        </div>
      </button>

      {(!collapsible || open) && children && (
        <div className="border-t border-inherit">{children}</div>
      )}
    </div>
  );
}

// ─── Payment method breakdown row ─────────────────────────────────────────────
function MethodRow({ method, paid, orderCount }: { method: string; paid: number; orderCount: number }) {
  const c = methodCls(method);

  return (
    <div className="flex items-center gap-4 px-5 py-3 hover:bg-muted/20 transition-colors">
      <div className={cn("flex items-center gap-2 w-32 shrink-0")}>
        <div className={cn("w-2 h-2 rounded-full shrink-0", c.dot)} />
        <span className={cn("text-xs font-black uppercase tracking-wider px-2 py-0.5 border", c.bg, c.text, c.border)}>
          {method}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        {/* Progress bar */}
        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500 rounded-full transition-all"
            style={{ width: "100%" }}
          />
        </div>
        <p className="text-[10px] text-muted-foreground mt-0.5">{orderCount} order{orderCount !== 1 ? "s" : ""}</p>
      </div>
      <div className="flex items-center gap-5 text-sm shrink-0">
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-600 leading-none mb-0.5">Paid</p>
          <p className="font-black text-emerald-700">Rs.&nbsp;{paid.toLocaleString()}</p>
        </div>
      </div>
    </div>
  );
}

// ─── Rider card ───────────────────────────────────────────────────────────────
function RiderCard({ entry, onCollected, onRefresh }: { entry: RiderCashEntry; onCollected: (riderId: string) => void; onRefresh: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const initials = entry.riderName.charAt(0).toUpperCase();

  const handleCollectAll = () => {
    startTransition(async () => {
      // Mark all rider's orders as paid
      const results = await Promise.all(entry.orders.map(o => markOrderPaid(o.id)));
      const allOk = results.every(r => r.success);
      if (allOk) {
        toast.success(`All cash collected from ${entry.riderName}`);
        onCollected(entry.riderId);
      } else {
        toast.error("Some orders could not be marked paid — try again");
        onRefresh();
      }
    });
  };

  return (
    <div className="border-b border-border/40 last:border-0">
      <div className="flex items-center gap-3 px-5 py-3.5">
        <div className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-xs font-black shrink-0 dark:bg-amber-900/40 dark:text-amber-400">
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-sm">{entry.riderName}</p>
          <p className="text-xs text-muted-foreground">
            {entry.orderCount} delivery order{entry.orderCount !== 1 ? "s" : ""} · cash not collected
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-black text-base text-amber-700 dark:text-amber-400">
            Rs.&nbsp;{entry.totalCash.toLocaleString()}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={handleCollectAll}
            className="h-7 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 gap-1"
          >
            {pending ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
            Collected
          </Button>
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            className="p-1 hover:bg-muted/50 rounded transition-colors"
          >
            {open
              ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
              : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="bg-amber-50/50 dark:bg-amber-950/10 px-5 pb-3 space-y-1">
          {entry.orders.map(o => (
            <div key={o.id} className="flex justify-between items-center text-xs py-1.5 border-b border-amber-100 dark:border-amber-900/30 last:border-0">
              <span className="font-mono font-bold text-amber-900 dark:text-amber-300">#{o.id}</span>
              <span className="text-muted-foreground truncate max-w-[160px] mx-3">{o.customerName}</span>
              <span className={cn("text-[9px] font-black px-1.5 py-0.5 border uppercase mr-2", methodCls(o.paymentMethod).bg, methodCls(o.paymentMethod).text, methodCls(o.paymentMethod).border)}>
                {o.paymentMethod}
              </span>
              <span className="font-black text-amber-700 dark:text-amber-400">Rs.&nbsp;{o.totalAmount.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Waiter card ──────────────────────────────────────────────────────────────
function WaiterCard({ entry, onCollected, onRefresh }: { entry: WaiterCashEntry; onCollected: (waiterId: string) => void; onRefresh: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const initials = entry.waiterName.charAt(0).toUpperCase();

  const handleCollectAll = () => {
    startTransition(async () => {
      const results = await Promise.all(entry.orders.map(o => markOrderPaid(o.id)));
      const allOk = results.every(r => r.success);
      if (allOk) {
        toast.success(`Cash reconciled for ${entry.waiterName}`);
        onCollected(entry.waiterId);
      } else {
        toast.error("Some orders could not be marked paid — try again");
        onRefresh();
      }
    });
  };

  return (
    <div className="border-b border-border/40 last:border-0">
      <div className="flex items-center gap-3 px-5 py-3.5">
        <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-black shrink-0 dark:bg-blue-900/40 dark:text-blue-400">
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-sm">{entry.waiterName}</p>
          <p className="text-xs text-muted-foreground">
            {entry.orderCount} counter order{entry.orderCount !== 1 ? "s" : ""} · not reconciled
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-black text-base text-blue-700 dark:text-blue-400">
            Rs.&nbsp;{entry.totalCash.toLocaleString()}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={handleCollectAll}
            className="h-7 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 gap-1"
          >
            {pending ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
            Reconciled
          </Button>
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            className="p-1 hover:bg-muted/50 rounded transition-colors"
          >
            {open
              ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
              : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="bg-blue-50/50 dark:bg-blue-950/10 px-5 pb-3 space-y-1">
          {entry.orders.map(o => (
            <div key={o.id} className="flex justify-between items-center text-xs py-1.5 border-b border-blue-100 dark:border-blue-900/30 last:border-0">
              <span className="font-mono font-bold text-blue-900 dark:text-blue-300">#{o.id}</span>
              <span className="text-muted-foreground truncate max-w-[150px] mx-3">{o.customerName}</span>
              <Badge variant="outline" className="text-[9px] capitalize mr-2">{o.orderType.replace("_", " ")}</Badge>
              <span className="font-black text-blue-700 dark:text-blue-400">Rs.&nbsp;{o.totalAmount.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── All-clear pill ───────────────────────────────────────────────────────────
function AllClear({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 px-5 py-4 text-sm text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="w-4 h-4 shrink-0" />
      {label}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export function RegisterClose({ data }: { data: RegisterCloseData }) {
  if (!data.shift) return null;
  return <RegisterCloseContent data={data} shift={data.shift} />;
}

function RegisterCloseContent({ data, shift }: { data: RegisterCloseData; shift: NonNullable<RegisterCloseData["shift"]> }) {
  const router = useRouter();

  const [riderCash, setRiderCash] = useState<RiderCashEntry[]>(data.riderCash);
  const [waiterCash, setWaiterCash] = useState<WaiterCashEntry[]>(data.waiterCash);

  const [actualCash, setActualCash] = useState("");
  const [notes, setNotes] = useState("");
  const [closing, startClosing] = useTransition();
  const [closedExpectedCash, setClosedExpectedCash] = useState<number | null>(null);

  // The initial uncollected cash when the page loads
  const [initialRiderCash] = useState(() => data.riderCash.reduce((s, r) => s + r.totalCash, 0));
  const [initialWaiterCash] = useState(() => data.waiterCash.reduce((s, w) => s + w.totalCash, 0));
  // Gross cash sales = already paid + originally unpaid
  const [grossCashSales] = useState(() => data.totalCashPaid + initialRiderCash + initialWaiterCash);

  const handleRiderCollected = (riderId: string) => setRiderCash(prev => prev.filter(r => r.riderId !== riderId));
  const handleWaiterCollected = (wId: string) => setWaiterCash(prev => prev.filter(w => w.waiterId !== wId));

  const cashWithRiders = riderCash.reduce((s, r) => s + r.totalCash, 0);
  const cashWithWaiters = waiterCash.reduce((s, w) => s + w.totalCash, 0);
  
  // Cash in register is Gross minus what is STILL outstanding
  const cashInRegister = grossCashSales - cashWithRiders - cashWithWaiters;
  const expectedCash = shift.startingFloat + cashInRegister;
  const reportExpectedCash = closedExpectedCash ?? expectedCash;
  const everythingClear = cashWithRiders === 0 && cashWithWaiters === 0;

  const handleCloseRegister = () => {
    const cash = Number(actualCash);
    if (!Number.isSafeInteger(cash) || cash < 0 || cash > 100_000_000 || actualCash.trim() === "") {
      toast.error("Enter a whole cash amount between Rs. 0 and Rs. 100,000,000.");
      return;
    }
    
    startClosing(async () => {
      const res = await closeRegister(shift.id, cash, notes);
      if (res.success) {
        setClosedExpectedCash(res.data?.expectedCash ?? expectedCash);
        toast.success("Register closed successfully. Printing Z-Report...");
        
        // Give the DOM a tiny fraction to stabilize, then trigger the print dialog
        setTimeout(() => {
          window.print();
          // Refresh the page AFTER the print dialog is handled so they see the Open Shift screen
          setTimeout(() => {
            router.refresh();
          }, 500);
        }, 100);
      } else {
        toast.error(res.error || "Failed to close register.");
      }
    });
  };

  return (
    <div className="space-y-5 print:space-y-0">
      
      {/* ── Top KPI cards ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:hidden">
        {/* Total paid sales */}
        <div className="border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/40 dark:bg-emerald-950/10 p-4 flex flex-col gap-2 rounded-none">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Total Paid Sales</span>
            <div className="p-1.5 bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 rounded-none">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-3xl font-black tracking-tight leading-none text-emerald-700 dark:text-emerald-400 tabular-nums">
            Rs.&nbsp;{data.totalPaidSales.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Cash + digital payments confirmed this shift</p>
        </div>

        {/* Expected Cash in register */}
        <div className="border border-border bg-card p-4 flex flex-col gap-2 rounded-none">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Expected Cash</span>
            <div className="p-1.5 bg-primary/10 text-primary rounded-none">
              <Banknote className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-3xl font-black tracking-tight leading-none tabular-nums">
            Rs.&nbsp;{expectedCash.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Physical drawer cash, including starting float</p>
        </div>

        {/* Digital payments */}
        <div className="border border-border bg-card p-4 flex flex-col gap-2 rounded-none">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Digital Payments</span>
            <div className="p-1.5 bg-primary/10 text-primary rounded-none">
              <Smartphone className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-3xl font-black tracking-tight leading-none tabular-nums">
            Rs.&nbsp;{data.totalDigitalPaid.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">JazzCash · EasyPaisa · Card</p>
        </div>

        {/* Credit outstanding */}
        <div className={cn(
          "border p-4 flex flex-col gap-2 rounded-none",
          data.totalUnpaidCredit > 0
            ? "border-rose-200 bg-rose-50/60 dark:border-rose-900/40 dark:bg-rose-950/10"
            : "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/40 dark:bg-emerald-950/10"
        )}>
          <div className="flex items-center justify-between">
            <span className={cn("text-[10px] font-black uppercase tracking-widest", data.totalUnpaidCredit > 0 ? "text-rose-500" : "text-emerald-600")}>
              Unpaid order value
            </span>
            <div className={cn("p-1.5 rounded-none", data.totalUnpaidCredit > 0 ? "bg-rose-100 text-rose-600 dark:bg-rose-900/50" : "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50")}>
              {data.totalUnpaidCredit > 0 ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            </div>
          </div>
          <p className={cn("text-3xl font-black tracking-tight leading-none tabular-nums", data.totalUnpaidCredit > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400")}>
            Rs.&nbsp;{data.totalUnpaidCredit.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">
            Excludes cash still held by counter staff
          </p>
        </div>
      </div>

      {/* ── All clear banner ─────────────────────────────────────────────── */}
      {everythingClear && (
        <div className="flex items-center gap-3 border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/40 dark:bg-emerald-950/10 px-5 py-4 print:hidden rounded-none">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <p className="font-black text-sm text-emerald-700 dark:text-emerald-400">Register is clear</p>
            <p className="text-xs text-muted-foreground mt-0.5">All cash collected. You can close the register.</p>
          </div>
        </div>
      )}

      {/* ── Details Sections ──────────────────────────────────────────────── */}
      <div className="print:hidden space-y-5">
        <Section
          title="Payment Method Breakdown"
          subtitle="How today's sales came in — strictly collected funds"
          icon={CreditCard}
          defaultOpen
          collapsible
        >
          {data.paymentMethodTotals.length === 0 ? (
            <AllClear label="No orders in this period." />
          ) : (
            <div className="divide-y divide-border/40">
              {[...data.paymentMethodTotals]
                .sort((a, b) => b.paid - a.paid)
                .map(m => <MethodRow key={m.method} {...m} />)}
            </div>
          )}
        </Section>

        <Section
          title="Cash With Riders"
          subtitle={
            riderCash.length === 0
              ? "All rider cash collected — nothing outstanding"
              : `${riderCash.length} rider${riderCash.length !== 1 ? "s" : ""} still holding delivery cash`
          }
          amount={cashWithRiders}
          icon={Bike}
          variant={cashWithRiders > 0 ? "warning" : "success"}
          collapsible={riderCash.length > 0}
          defaultOpen={riderCash.length > 0}
          badge={
            riderCash.length > 0
              ? <Badge variant="outline" className="text-[9px] text-amber-700 border-amber-300 bg-amber-50 rounded-none">{riderCash.length} rider{riderCash.length !== 1 ? "s" : ""}</Badge>
              : undefined
          }
        >
          {riderCash.length === 0 ? (
            <AllClear label="All rider cash accounted for. Nothing outstanding." />
          ) : (
            riderCash.map(entry => (
              <RiderCard key={entry.riderId} entry={entry} onCollected={handleRiderCollected} onRefresh={() => router.refresh()} />
            ))
          )}
        </Section>

        <Section
          title="Cash With Waiters / Counter"
          subtitle={
            waiterCash.length === 0
              ? "All counter cash reconciled — nothing outstanding"
              : `${waiterCash.length} staff member${waiterCash.length !== 1 ? "s" : ""} with unreturned counter cash`
          }
          amount={cashWithWaiters}
          icon={Users}
          variant={cashWithWaiters > 0 ? "warning" : "success"}
          collapsible={waiterCash.length > 0}
          defaultOpen={waiterCash.length > 0}
          badge={
            waiterCash.length > 0
              ? <Badge variant="outline" className="text-[9px] text-blue-700 border-blue-300 bg-blue-50 rounded-none">{waiterCash.length} staff</Badge>
              : undefined
          }
        >
          {waiterCash.length === 0 ? (
            <AllClear label="All counter cash reconciled." />
          ) : (
            waiterCash.map(entry => (
              <WaiterCard key={entry.waiterId} entry={entry} onCollected={handleWaiterCollected} onRefresh={() => router.refresh()} />
            ))
          )}
        </Section>

        {/* ── Register reconciliation panel ────────────────────────────────── */}
        <div className="border border-primary/25 bg-primary/5 dark:bg-primary/[0.07] overflow-hidden rounded-none">
          <div className="flex items-center gap-3 px-5 py-4 border-b border-primary/15">
            <div className="p-2 bg-primary/15 text-primary rounded-none">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-sm uppercase tracking-widest">Register Reconciliation</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Where all the money is right now</p>
            </div>
          </div>

          <div className="py-1">
            <RecRow label="Total cash sales (Paid & Unpaid)"            amount={grossCashSales}        sign="+" />
            <RecRow label="Cash with riders (not yet collected)"        amount={cashWithRiders}        sign="-" muted={cashWithRiders === 0} />
            <RecRow label="Cash with waiters / counter (not returned)"  amount={cashWithWaiters}       sign="-" muted={cashWithWaiters === 0} />
            <Separator className="my-1 bg-primary/15" />
            <RecRow label="Cash from sales in register"                 amount={cashInRegister} sign="=" />
            <RecRow label="Starting Float"                              amount={shift.startingFloat} sign="+" />
            <Separator className="my-1 bg-primary/15" />
            <RecRow label="Total Expected Cash in Drawer"               amount={expectedCash} sign="=" />
          </div>
        </div>

        {/* Close Actions */}
        <div className="flex flex-col items-end gap-2 pt-4 pb-12">
          {!everythingClear && <p className="text-sm text-amber-700">Reconcile cash held by riders and counter staff before closing.</p>}
          <Dialog>
            <DialogTrigger asChild>
              <Button size="lg" disabled={!everythingClear || closing} className="rounded-none font-bold uppercase tracking-wider h-12 px-8">
                Close Register
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md rounded-none">
              <DialogHeader>
                <DialogTitle className="font-black uppercase tracking-tight">Close Shift & Generate Z-Report</DialogTitle>
                <DialogDescription>
                  Count the physical cash in the drawer and enter it below. The system will calculate any variance automatically.
                </DialogDescription>
              </DialogHeader>
              
              <div className="py-4 space-y-4">
                <div className="bg-muted/50 p-4 flex items-center justify-between border border-border">
                  <span className="font-semibold text-sm">Shift Started</span>
                  <Badge variant="outline" className="rounded-none">{format(new Date(shift.openedAt), "MMM d, yyyy h:mm a")}</Badge>
                </div>
                
                <div className="space-y-2">
                  <label htmlFor="actual" className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                    Actual Counted Cash (Rs.)
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-muted-foreground">Rs.</span>
                    <Input 
                      id="actual"
                      type="number" min="0" max="100000000" step="1"
                      placeholder="Enter exact drawer amount..." 
                      value={actualCash}
                      onChange={(e) => setActualCash(e.target.value)}
                      className="pl-12 h-12 text-xl font-black rounded-none focus-visible:ring-primary"
                      disabled={closing}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label htmlFor="notes" className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                    Notes (Optional)
                  </label>
                  <Textarea 
                    id="notes" 
                    placeholder="Reason for missing cash or general shift notes..." 
                    value={notes} 
                    onChange={(e) => setNotes(e.target.value)} 
                    className="rounded-none resize-none focus-visible:ring-primary min-h-[100px]"
                    disabled={closing}
                  />
                </div>
              </div>
              
              <DialogFooter>
                <DialogClose asChild><Button variant="ghost" className="rounded-none font-bold">Keep Shift Open</Button></DialogClose>
                <Button 
                  onClick={handleCloseRegister} 
                  disabled={closing || !everythingClear || !actualCash.trim()}
                  className="rounded-none font-bold"
                >
                  {closing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Close Shift & Print Z-Report
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* ── Print-only: 80mm Thermal Receipt ───────────────────────────────────────────── */}
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          body * { visibility: hidden !important; }
          .register-print-slip, .register-print-slip * { visibility: visible !important; }
          .register-print-slip {
            position: absolute;
            left: 0;
            top: 0;
            width: 80mm;
            padding: 3mm 4mm;
            margin: 0;
            font-family: 'Courier New', monospace;
            color: #000;
            background: #fff;
            font-size: 11px;
            line-height: 1.3;
            print-color-adjust: exact;
            -webkit-print-color-adjust: exact;
          }
          @page { margin: 0; size: 80mm auto; }
        }
      `}} />

      <div className="hidden print:block register-print-slip">
        {/* ── Header ── */}
        <div style={{ textAlign: "center", marginBottom: "8px" }}>
          <div style={{ borderBottom: "2px dashed #000", margin: "6px 0" }} />
          <div style={{ fontSize: "20px", fontWeight: "900", margin: "8px 0", overflowWrap: "anywhere" }}>
            {data.restaurantName || "Restaurant"}
          </div>
          <div style={{ fontSize: "16px", fontWeight: "900", letterSpacing: "2px" }}>
            END OF SHIFT REPORT
          </div>
          <div style={{ borderBottom: "2px dashed #000", margin: "6px 0" }} />
        </div>

        {/* ── Shift Metadata ── */}
        <div style={{ marginBottom: "8px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0" }}>
            <span style={{ fontWeight: "700" }}>Shift Opened:</span>
            <span>{format(new Date(shift.openedAt), "dd/MM/yyyy hh:mm a")}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0" }}>
            <span style={{ fontWeight: "700" }}>Printed:</span>
            <span>{format(new Date(), "dd/MM/yyyy hh:mm a")}</span>
          </div>
        </div>

        <div style={{ borderBottom: "1px dashed #000", margin: "6px 0" }} />

        {/* ── Sales Summary ── */}
        <div style={{ marginBottom: "8px" }}>
          <div style={{ fontSize: "14px", fontWeight: "900", marginBottom: "6px", textAlign: "center" }}>
            SALES SUMMARY
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", fontSize: "13px" }}>
            <span style={{ fontWeight: "700" }}>Total Paid Sales</span>
            <span style={{ fontWeight: "900" }}>Rs {data.totalPaidSales.toLocaleString()}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", fontSize: "13px" }}>
            <span style={{ fontWeight: "700" }}>Unpaid order value</span>
            <span style={{ fontWeight: "900" }}>Rs {data.totalUnpaidCredit.toLocaleString()}</span>
          </div>
        </div>

        <div style={{ borderBottom: "1px dashed #000", margin: "6px 0" }} />

        {/* ── Payment Method Breakdown ── */}
        <div style={{ marginBottom: "8px" }}>
          <div style={{ fontSize: "14px", fontWeight: "900", marginBottom: "6px", textAlign: "center" }}>
            PAYMENT BREAKDOWN
          </div>

          {/* Table Header */}
          <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #000", paddingBottom: "3px", marginBottom: "4px", fontSize: "11px", fontWeight: "900" }}>
            <span style={{ flex: 1 }}>Method</span>
            <span style={{ width: "40px", textAlign: "center" }}>Qty</span>
            <span style={{ width: "70px", textAlign: "right" }}>Amount</span>
          </div>

          {data.paymentMethodTotals.length === 0 ? (
            <div style={{ textAlign: "center", padding: "4px 0", fontSize: "11px" }}>No orders</div>
          ) : (
            [...data.paymentMethodTotals]
              .sort((a, b) => b.paid - a.paid)
              .map(m => (
                <div key={m.method} style={{ display: "flex", justifyContent: "space-between", margin: "3px 0", fontSize: "12px" }}>
                  <span style={{ flex: 1, fontWeight: "700" }}>{m.method}</span>
                  <span style={{ width: "40px", textAlign: "center" }}>{m.orderCount}</span>
                  <span style={{ width: "70px", textAlign: "right", fontWeight: "800" }}>Rs {m.paid.toLocaleString()}</span>
                </div>
              ))
          )}

          <div style={{ borderTop: "1px solid #000", marginTop: "4px", paddingTop: "4px", display: "flex", justifyContent: "space-between", fontSize: "13px", fontWeight: "900" }}>
            <span>TOTAL</span>
            <span>Rs {data.totalPaidSales.toLocaleString()}</span>
          </div>
        </div>

        <div style={{ borderBottom: "2px dashed #000", margin: "6px 0" }} />

        {/* ── Cash Reconciliation ── */}
        <div style={{ marginBottom: "8px" }}>
          <div style={{ fontSize: "14px", fontWeight: "900", marginBottom: "6px", textAlign: "center" }}>
            CASH RECONCILIATION
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0" }}>
            <span>Starting Float</span>
            <span style={{ fontWeight: "800" }}>Rs {shift.startingFloat.toLocaleString()}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0" }}>
            <span>(+) Cash Sales</span>
            <span style={{ fontWeight: "800" }}>Rs {grossCashSales.toLocaleString()}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0" }}>
            <span>(-) With Riders</span>
            <span style={{ fontWeight: "800" }}>Rs {cashWithRiders.toLocaleString()}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0" }}>
            <span>(-) With Waiters</span>
            <span style={{ fontWeight: "800" }}>Rs {cashWithWaiters.toLocaleString()}</span>
          </div>

          <div style={{ borderTop: "1px dashed #000", marginTop: "4px", paddingTop: "4px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0", fontSize: "13px", fontWeight: "900" }}>
              <span>Expected Cash</span>
              <span>Rs {reportExpectedCash.toLocaleString()}</span>
            </div>
          </div>

          <div style={{ borderTop: "1px dashed #000", marginTop: "4px", paddingTop: "4px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0", fontSize: "13px" }}>
              <span style={{ fontWeight: "700" }}>Actual Counted</span>
              <span style={{ fontWeight: "900" }}>{actualCash ? `Rs ${Number(actualCash).toLocaleString()}` : "____________"}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", margin: "3px 0", fontSize: "13px" }}>
              <span style={{ fontWeight: "700" }}>Variance</span>
              <span style={{ fontWeight: "900" }}>
                {actualCash
                  ? `Rs ${(Number(actualCash) - reportExpectedCash).toLocaleString()} ${(Number(actualCash) - reportExpectedCash) >= 0 ? "(OVER)" : "(SHORT)"}`
                  : "____________"}
              </span>
            </div>
          </div>
        </div>

        <div style={{ borderBottom: "2px dashed #000", margin: "8px 0" }} />

        {/* ── Declaration ── */}
        <div style={{ textAlign: "center", marginTop: "16px" }}>
          <div style={{ fontSize: "12px", fontWeight: "700", marginBottom: "20px" }}>DECLARATION</div>
          <div style={{ margin: "24px 0 8px" }}>
            <div style={{ borderBottom: "1px solid #000", width: "70%", margin: "0 auto" }} />
            <div style={{ fontSize: "11px", fontWeight: "700", marginTop: "4px" }}>Manager Signature</div>
          </div>
          <div style={{ margin: "24px 0 8px" }}>
            <div style={{ borderBottom: "1px solid #000", width: "70%", margin: "0 auto" }} />
            <div style={{ fontSize: "11px", fontWeight: "700", marginTop: "4px" }}>Date</div>
          </div>
        </div>

        <div style={{ borderBottom: "1px dashed #000", margin: "8px 0" }} />
        <div style={{ textAlign: "center", fontSize: "10px", marginTop: "8px", fontWeight: "600" }}>
          End of Report
        </div>
      </div>
    </div>
  );
}

// ─── Reconciliation row helper ────────────────────────────────────────────────
function RecRow({
  label,
  amount,
  sign,
  muted = false,
}: {
  label: string;
  amount: number;
  sign: "+" | "-" | "=";
  muted?: boolean;
}) {
  const color = { "+": "text-emerald-700 dark:text-emerald-400", "-": "text-rose-600 dark:text-rose-400", "=": "text-primary" };
  return (
    <div className={cn("flex justify-between items-center px-5 py-2.5", muted && "opacity-50")}>
      <div className="flex items-center gap-2 text-sm">
        <span className={cn("w-4 text-center font-black text-base", color[sign])}>{sign}</span>
        <span className="text-muted-foreground">{label}</span>
      </div>
      <span className={cn("font-black tabular-nums", sign === "=" ? "text-xl text-primary" : `text-base ${color[sign]}`)}>
        Rs.&nbsp;{amount.toLocaleString()}
      </span>
    </div>
  );
}
