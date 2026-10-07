"use client";

import { useState } from "react";
import { CalendarDays, CreditCard, FileText, ReceiptText } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import type { RestaurantBillingDTO } from "@/server/billing/restaurant-read-model";

function dateLabel(value: string | null) {
  return value ? new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" }).format(new Date(value)) : "Not scheduled";
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: "border-emerald-200 bg-emerald-50 text-emerald-800",
    paid: "border-emerald-200 bg-emerald-50 text-emerald-800",
    trial: "border-blue-200 bg-blue-50 text-blue-800",
    pending: "border-amber-200 bg-amber-50 text-amber-900",
    partially_paid: "border-amber-200 bg-amber-50 text-amber-900",
    overdue: "border-red-200 bg-red-50 text-red-800",
    past_due: "border-red-200 bg-red-50 text-red-800",
    cancelled: "border-muted bg-muted text-muted-foreground",
    waived: "border-muted bg-muted text-muted-foreground",
    unconfigured: "border-muted bg-muted text-muted-foreground",
  };
  return <Badge variant="outline" className={`capitalize ${styles[status] ?? ""}`}>{status.replaceAll("_", " ")}</Badge>;
}

export function RestaurantBillingPanel({ data, superAdmin = false, restaurantName }: { data: RestaurantBillingDTO; superAdmin?: boolean; restaurantName?: string }) {
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const invoice = data.invoices.find((item) => item.id === selectedInvoiceId) ?? null;
  const subscription = data.subscription;

  return <div className="space-y-5">
    <div>
      <h2 className="text-lg font-semibold">Plan &amp; Billing</h2>
      <p className="text-sm text-muted-foreground">View your Eats plan, billing status, invoices, and payment history.</p>
    </div>
    {data.plan && subscription ? <Card>
      <CardHeader className="pb-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle>{data.plan.name}</CardTitle><CardDescription className="mt-1">{formatCurrency(data.plan.effectiveMonthlyPrice)} / month{data.plan.effectiveMonthlyPrice !== data.plan.standardMonthlyPrice ? ` · Standard ${formatCurrency(data.plan.standardMonthlyPrice)} / month` : ""}</CardDescription></div><StatusBadge status={subscription.status} /></div></CardHeader>
      <CardContent className="grid gap-4 border-t pt-4 sm:grid-cols-3">
        {subscription.status === "trial" ? <div><p className="text-xs text-muted-foreground">Trial ends</p><p className="mt-1 font-medium">{dateLabel(subscription.trialEndsAt)}</p><p className="text-xs text-muted-foreground">Price after trial: {formatCurrency(data.plan.effectiveMonthlyPrice)} / month</p></div> : <div><p className="text-xs text-muted-foreground">Next billing</p><p className="mt-1 font-medium">{dateLabel(subscription.nextBillingAt)}</p></div>}
        <div><p className="text-xs text-muted-foreground">Amount due next</p><p className="mt-1 font-medium">{data.summary.nextAmountDue === null ? "Not scheduled" : formatCurrency(data.summary.nextAmountDue)}</p></div>
        <div><p className="text-xs text-muted-foreground">Outstanding invoices</p><p className="mt-1 font-medium">{formatCurrency(data.summary.outstanding)}</p></div>
      </CardContent>
    </Card> : <Card><CardContent className="flex gap-3 p-5"><div className="rounded-md bg-muted p-2"><CreditCard className="size-5 text-muted-foreground" /></div><div><p className="font-semibold">Plan not configured</p><p className="mt-1 text-sm text-muted-foreground">Your Eats subscription has not been configured yet. Contact Eats for billing assistance.</p></div></CardContent></Card>}

    {superAdmin && <div className="flex justify-end"><Button variant="outline" asChild><Link href={`/super-admin/finance/billing?tab=trials&restaurant=${encodeURIComponent(restaurantName ?? "")}`}><ReceiptText className="mr-2 size-4" />View billing operations</Link></Button></div>}

    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><FileText className="size-4" />Invoices</CardTitle><CardDescription>Latest 10 subscription invoices.</CardDescription></CardHeader>
      <CardContent className="p-0"><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-sm"><thead className="border-y bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="p-3">Invoice</th><th className="p-3">Period</th><th className="p-3">Issued / due</th><th className="p-3 text-right">Amount</th><th className="p-3">Status</th><th className="p-3 text-right">Details</th></tr></thead><tbody className="divide-y">{data.invoices.map((item) => <tr key={item.id}><td className="p-3 font-medium">{item.number}</td><td className="p-3">{item.periodStart} – {item.periodEnd}</td><td className="p-3">{dateLabel(item.issuedAt)}<span className="block text-xs text-muted-foreground">Due {dateLabel(item.dueAt)}</span></td><td className="p-3 text-right tabular-nums">{formatCurrency(item.totalAmount)}<span className="block text-xs text-muted-foreground">Due {formatCurrency(item.balance)}</span></td><td className="p-3"><StatusBadge status={item.status} /></td><td className="p-3 text-right"><Button type="button" variant="ghost" size="sm" onClick={() => setSelectedInvoiceId(item.id)}>View</Button></td></tr>)}{data.invoices.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-sm text-muted-foreground">No invoices yet.</td></tr>}</tbody></table></div></CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="size-4" />Payment history</CardTitle><CardDescription>Latest 10 subscription payments and reversals.</CardDescription></CardHeader>
      <CardContent className="p-0"><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead className="border-y bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="p-3">Date</th><th className="p-3">Invoice</th><th className="p-3">Method / reference</th><th className="p-3">Type</th><th className="p-3 text-right">Amount</th></tr></thead><tbody className="divide-y">{data.payments.map((payment) => <tr key={payment.id}><td className="p-3">{dateLabel(payment.date)}</td><td className="p-3 font-medium">{payment.invoiceNumber}</td><td className="p-3 capitalize">{payment.method.replaceAll("_", " ")}<span className="block text-xs text-muted-foreground">{payment.reference || "No reference"}</span></td><td className="p-3 capitalize">{payment.kind}</td><td className="p-3 text-right tabular-nums">{payment.kind === "reversal" ? "−" : ""}{formatCurrency(payment.amount)}</td></tr>)}{data.payments.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-sm text-muted-foreground">No payments yet.</td></tr>}</tbody></table></div></CardContent>
    </Card>

    <Dialog open={Boolean(invoice)} onOpenChange={(open) => { if (!open) setSelectedInvoiceId(null); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{invoice?.number ?? "Invoice details"}</DialogTitle><DialogDescription>Subscription invoice · {invoice ? `${invoice.periodStart} – ${invoice.periodEnd}` : ""}</DialogDescription></DialogHeader>{invoice && <div className="space-y-3 text-sm"><Detail label="Issued" value={dateLabel(invoice.issuedAt)} /><Detail label="Due" value={dateLabel(invoice.dueAt)} /><Detail label="Subscription charge" value={formatCurrency(invoice.subscriptionAmount)} />{invoice.setupFeeAmount > 0 && <Detail label="Setup fee" value={formatCurrency(invoice.setupFeeAmount)} />}{invoice.discountAmount > 0 && <Detail label="Discount" value={`−${formatCurrency(invoice.discountAmount)}`} />}<Detail label="Invoice total" value={formatCurrency(invoice.totalAmount)} strong /><Detail label="Paid" value={formatCurrency(invoice.amountPaid)} /><Detail label="Outstanding" value={formatCurrency(invoice.balance)} strong /><Detail label="Status" value={invoice.status.replaceAll("_", " ")} /></div>}</DialogContent>
    </Dialog>
  </div>;
}

function Detail({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex justify-between gap-4 border-b pb-2"><span className="text-muted-foreground">{label}</span><span className={strong ? "font-semibold" : "font-medium"}>{value}</span></div>;
}
