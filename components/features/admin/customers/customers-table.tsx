"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { usePathname, useRouter } from "next/navigation";
import { Ban, Check, ChevronLeft, ChevronRight, Search, UserRound } from "lucide-react";
import { toast } from "sonner";
import { setCustomerPhoneBlocked } from "@/server/actions/customers";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

interface CustomerData {
  phone: string | null;
  name: string | null;
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  lifetimeSpend: number;
  lastOrderAt: Date | null;
  isBlocked: boolean;
  blockReason: string | null;
}

export function CustomersTable({ data, page, pageCount, total, search }: { data: CustomerData[]; page: number; pageCount: number; total: number; search: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [searchValue, setSearchValue] = useState(search);
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const searchCustomers = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (searchValue.trim()) params.set("search", searchValue.trim());
    router.push(`${pathname}${params.size ? `?${params}` : ""}`);
  };
  const changePage = (nextPage: number) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (nextPage > 1) params.set("page", String(nextPage));
    router.push(`${pathname}${params.size ? `?${params}` : ""}`);
  };
  const updateBlock = (customer: CustomerData, blocked: boolean) => {
    if (!customer.phone) return;
    setPendingPhone(customer.phone);
    startTransition(async () => {
      try {
        const result = await setCustomerPhoneBlocked({ phone: customer.phone!, customerName: customer.name ?? "Customer", blocked, reason: blocked ? "Blocked by restaurant admin" : undefined });
        if (!result.success) { toast.error(result.error); return; }
        toast.success(blocked ? "Phone number blocked from ordering" : "Phone number restored");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not update order access.");
      } finally { setPendingPhone(null); }
    });
  };

  return <div className="space-y-4">
    <form onSubmit={searchCustomers} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative w-full sm:max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Search delivery customer or phone" className="pl-9" /></div>
      <p className="text-sm text-muted-foreground">{total} delivery customers</p>
    </form>
    <div className="overflow-x-auto rounded-md border bg-card">
      <Table>
        <TableHeader><TableRow className="bg-muted/30"><TableHead>Customer</TableHead><TableHead>Delivery orders</TableHead><TableHead>Delivered</TableHead><TableHead>Cancelled / rejected</TableHead><TableHead>Delivered spend</TableHead><TableHead>Last order</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Order access</TableHead></TableRow></TableHeader>
        <TableBody>
          {data.length === 0 ? <TableRow><TableCell colSpan={8} className="h-32 text-center text-muted-foreground">No delivery customers found.</TableCell></TableRow> : data.map((customer) => <TableRow key={customer.phone}>
            <TableCell><div className="flex items-center gap-2"><UserRound className="h-4 w-4 text-muted-foreground" /><div><p className="font-medium">{customer.name || "Customer"}</p><p className="text-xs text-muted-foreground">{customer.phone}</p></div></div></TableCell>
            <TableCell>{customer.totalOrders}</TableCell><TableCell>{customer.deliveredOrders}</TableCell><TableCell>{customer.cancelledOrders}</TableCell>
            <TableCell className="font-medium">Rs. {customer.lifetimeSpend.toLocaleString()}</TableCell>
            <TableCell>{customer.lastOrderAt ? format(new Date(customer.lastOrderAt), "MMM d, yyyy") : "—"}</TableCell>
            <TableCell><Badge variant={customer.isBlocked ? "destructive" : "outline"} className={!customer.isBlocked ? "border-emerald-300 bg-emerald-50 text-emerald-700" : ""}>{customer.isBlocked ? "Blocked" : "Can order"}</Badge>{customer.blockReason && customer.isBlocked && <p className="mt-1 max-w-40 truncate text-xs text-muted-foreground" title={customer.blockReason}>{customer.blockReason}</p>}</TableCell>
            <TableCell className="text-right">{customer.isBlocked ? <Button size="sm" variant="outline" disabled={isPending && pendingPhone === customer.phone} onClick={() => updateBlock(customer, false)}><Check className="mr-1 h-4 w-4" />Restore</Button> : <AlertDialog><AlertDialogTrigger asChild><Button size="sm" variant="outline" disabled={!customer.phone || isPending}><Ban className="mr-1 h-4 w-4 text-destructive" />Block number</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Block this phone number?</AlertDialogTitle><AlertDialogDescription>New orders using {customer.phone} will be rejected, including delivery and pickup orders. Existing orders will remain unchanged.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => updateBlock(customer, true)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Block number</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>}</TableCell>
          </TableRow>)}
        </TableBody>
      </Table>
    </div>
    {pageCount > 1 && <div className="flex items-center justify-between text-sm text-muted-foreground"><span>Showing {(page - 1) * 25 + 1}–{Math.min(page * 25, total)} of {total}</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={page <= 1 || isPending} onClick={() => changePage(page - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button><span>Page {page} of {pageCount}</span><Button size="sm" variant="outline" disabled={page >= pageCount || isPending} onClick={() => changePage(page + 1)}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button></div></div>}
  </div>;
}
