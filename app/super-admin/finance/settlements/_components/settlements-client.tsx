"use client";

import { useState, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getTenantBalances, settleTenantBalance } from "@/server/actions/super-admin/settlements";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";
import { format } from "date-fns";
import Link from "next/link";
import { Search, Printer, DollarSign, CheckCircle2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function SettlementsClient() {
  const [search, setSearch] = useState("");
  const [selectedTenant, setSelectedTenant] = useState<any>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const queryClient = useQueryClient();

  const { data: tenants = [], isLoading } = useQuery({
    queryKey: ["super-admin", "finance", "settlements"],
    queryFn: () => getTenantBalances(),
    staleTime: 5 * 60 * 1000,
  });

  const filteredTenants = useMemo(() => {
    return tenants.filter(t => 
      t.name.toLowerCase().includes(search.toLowerCase()) || 
      t.slug.toLowerCase().includes(search.toLowerCase())
    );
  }, [tenants, search]);

  const openSettlementDialog = (tenant: any) => {
    setSelectedTenant(tenant);
    setIsDialogOpen(true);
  };

  if (isLoading) {
    return <SettlementsSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <PageHeader 
          heading="Tenant Settlements" 
          description="Manage tenant payouts, collect platform fees, and print settlement slips."
        />
      </div>

      <div className="flex items-center space-x-2">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Search tenants..." 
            className="pl-8" 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="border rounded-md bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-zinc-500 uppercase bg-zinc-50 border-b">
              <tr>
                <th className="px-4 py-3 font-medium">Tenant</th>
                <th className="px-4 py-3 font-medium">Platform Config</th>
                <th className="px-4 py-3 font-medium">Total Orders</th>
                <th className="px-4 py-3 font-medium">Last Settlement</th>
                <th className="px-4 py-3 font-medium text-right">Current Balance</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredTenants.map((tenant) => {
                const owesPlatform = tenant.currentBalance < 0;
                
                return (
                  <tr key={tenant.id} className="hover:bg-zinc-50/50">
                    <td className="px-4 py-3 font-medium text-zinc-900">
                      <div>{tenant.name}</div>
                      <div className="text-xs text-zinc-500 font-normal">{tenant.slug}</div>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      <div className="text-xs">{Number(tenant.commissionRate)}% Comm.</div>
                      <div className="text-xs text-zinc-400">+{formatCurrency(tenant.fixedFeePerOrder)} Fee</div>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {tenant.totalOrders}
                    </td>
                    <td className="px-4 py-3 text-zinc-500">
                      {tenant.lastSettlementAt ? format(new Date(tenant.lastSettlementAt), "MMM dd, yyyy") : "Never"}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      <span className={owesPlatform ? "text-rose-600" : tenant.currentBalance > 0 ? "text-emerald-600" : "text-zinc-600"}>
                        {formatCurrency(tenant.currentBalance)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button 
                          size="sm" 
                          variant={owesPlatform ? "default" : "outline"}
                          className={owesPlatform ? "bg-primary text-primary-foreground" : ""}
                          onClick={() => openSettlementDialog(tenant)}
                        >
                          <DollarSign className="w-4 h-4 mr-1" />
                          Settle
                        </Button>
                        <Button size="sm" variant="secondary" asChild>
                          <Link href={`/super-admin/finance/settlements/${tenant.id}`}>
                            Details
                          </Link>
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredTenants.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                    No tenants found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedTenant && (
        <SettlementDialog 
          tenant={selectedTenant} 
          open={isDialogOpen} 
          onOpenChange={setIsDialogOpen}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ["super-admin", "finance", "settlements"] })}
        />
      )}
    </div>
  );
}

function SettlementDialog({ tenant, open, onOpenChange, onSuccess }: { tenant: any, open: boolean, onOpenChange: (open: boolean) => void, onSuccess: () => void }) {
  // If balance is negative, they owe the platform. 
  // We want to enter a positive settlement amount to bring balance to 0.
  const owesAmount = tenant.currentBalance < 0 ? Math.abs(tenant.currentBalance) : 0;
  
  const [amount, setAmount] = useState<number>(owesAmount);
  const [notes, setNotes] = useState("");
  const [isSettled, setIsSettled] = useState(false);
  
  const printRef = useRef<HTMLDivElement>(null);

  const settleMutation = useMutation({
    mutationFn: () => settleTenantBalance(tenant.id, amount, notes),
    onSuccess: () => {
      setIsSettled(true);
      toast.success("Settlement recorded successfully.");
      onSuccess();
    },
    onError: (err: any) => toast.error(err.message || "Failed to settle balance")
  });

  const handlePrint = () => {
    if (!printRef.current) return;
    const printContent = printRef.current.innerHTML;
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.document.write(`
      <html>
        <head>
          <title>Settlement Slip - ${tenant.name}</title>
          <style>
            body { font-family: sans-serif; padding: 40px; color: #18181b; }
            .header { border-bottom: 2px solid #e4e4e7; padding-bottom: 20px; margin-bottom: 30px; }
            .title { font-size: 24px; font-weight: bold; margin: 0 0 5px 0; }
            .subtitle { color: #71717a; font-size: 14px; margin: 0; }
            .row { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #f4f4f5; }
            .total-row { display: flex; justify-content: space-between; padding: 20px 0; font-size: 20px; font-weight: bold; }
            .notes { margin-top: 40px; padding: 15px; background: #f4f4f5; border-radius: 6px; font-size: 14px; }
            .footer { margin-top: 60px; text-align: center; font-size: 12px; color: #a1a1aa; }
          </style>
        </head>
        <body>
          ${printContent}
          <div className="footer">
            Generated by Platform Administration System<br/>
            ${format(new Date(), "PPpp")}
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    // Small delay to ensure styles load
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  const resetAndClose = (openState: boolean) => {
    if (!openState) {
      setTimeout(() => {
        setIsSettled(false);
        setNotes("");
        setAmount(owesAmount);
      }, 200);
    }
    onOpenChange(openState);
  };

  return (
    <Dialog open={open} onOpenChange={resetAndClose}>
      <DialogContent className="sm:max-w-md">
        {!isSettled ? (
          <>
            <DialogHeader>
              <DialogTitle>Settle Balance - {tenant.name}</DialogTitle>
              <DialogDescription>
                Record a payment received from this tenant to clear their platform fees.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="p-4 bg-zinc-50 border rounded-lg flex justify-between items-center">
                <span className="text-sm font-medium">Current Balance:</span>
                <span className={`text-lg font-bold ${tenant.currentBalance < 0 ? 'text-rose-600' : ''}`}>
                  {formatCurrency(tenant.currentBalance)}
                </span>
              </div>
              
              <div className="space-y-2">
                <Label>Settlement Amount Received (Rs)</Label>
                <Input 
                  type="number" 
                  value={amount} 
                  onChange={(e) => setAmount(Number(e.target.value))} 
                  min={1}
                />
              </div>

              <div className="space-y-2">
                <Label>Reference Notes (Optional)</Label>
                <Input 
                  placeholder="e.g., Bank Transfer Ref 100234" 
                  value={notes} 
                  onChange={(e) => setNotes(e.target.value)} 
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button 
                onClick={() => settleMutation.mutate()} 
                disabled={settleMutation.isPending || amount <= 0}
                className="bg-primary hover:bg-primary/90"
              >
                {settleMutation.isPending ? "Processing..." : "Record Settlement"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            {/* Hidden printable content */}
            <div className="hidden">
              <div ref={printRef}>
                <div className="header">
                  <h1 className="title">Settlement Receipt</h1>
                  <p className="subtitle">Official Platform Record</p>
                </div>
                
                <div className="row">
                  <span>Tenant Name:</span>
                  <strong>${tenant.name}</strong>
                </div>
                <div className="row">
                  <span>Tenant ID:</span>
                  <span>${tenant.slug}</span>
                </div>
                <div className="row">
                  <span>Date Processed:</span>
                  <span>${format(new Date(), "PPP")}</span>
                </div>
                
                <div className="total-row">
                  <span>Amount Settled:</span>
                  <span>${formatCurrency(amount)}</span>
                </div>
                
                ${notes ? `
                  <div className="notes">
                    <strong>Reference / Notes:</strong><br/>
                    ${notes}
                  </div>
                ` : ''}
              </div>
            </div>

            <DialogHeader>
              <DialogTitle className="flex items-center text-emerald-600">
                <CheckCircle2 className="w-5 h-5 mr-2" /> Settlement Complete
              </DialogTitle>
              <DialogDescription>
                The ledger has been updated and the tenant's balance is cleared.
              </DialogDescription>
            </DialogHeader>
            <div className="py-8 flex flex-col items-center justify-center space-y-4">
              <div className="text-4xl font-black text-zinc-900">{formatCurrency(amount)}</div>
              <div className="text-sm text-zinc-500">Successfully recorded to ledger.</div>
            </div>
            <DialogFooter className="sm:justify-between flex-row">
              <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
              <Button onClick={handlePrint} className="bg-zinc-900 text-white hover:bg-zinc-800">
                <Printer className="w-4 h-4 mr-2" /> Print Slip
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SettlementsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="flex items-center space-x-2">
        <Skeleton className="h-9 w-96" />
      </div>
      <div className="border rounded-md bg-white p-4 space-y-4">
        <Skeleton className="h-8 w-full" />
        {[1, 2, 3, 4, 5].map(i => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}
