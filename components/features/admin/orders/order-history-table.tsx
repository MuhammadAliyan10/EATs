"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { format, parseISO } from "date-fns";
import { Search, History, Download, MoreHorizontal, Eye, CalendarDays, X } from "lucide-react";
import { useDebounce } from "use-debounce";
import type { DateRange } from "react-day-picker";
import { Checkbox } from "@/components/ui/checkbox";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { exportOrderHistoryCsv, type OrderHistoryRow } from "@/server/actions/order-history";
import { toast } from "sonner";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface OrderHistoryTableProps {
  orders: OrderHistoryRow[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
}

const statusConfig: Record<string, { label: string; className: string }> = {
  pending:          { label: "Pending",         className: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400" },
  approved:         { label: "Approved",        className: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400" },
  preparing:        { label: "Preparing",       className: "bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/30 dark:text-yellow-400" },
  out_for_delivery: { label: "Out for Delivery",className: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/30 dark:text-indigo-400" },
  delivered:        { label: "Delivered",       className: "bg-green-50 text-green-700 border-green-200 dark:bg-green-950/30 dark:text-green-400" },
  cancelled:        { label: "Cancelled",       className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400" },
  rejected:         { label: "Rejected",        className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400" },
  delayed:          { label: "Delayed",         className: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/30 dark:text-orange-400" },
  ready_for_pickup: { label: "Ready for Pickup",className: "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/30 dark:text-teal-400" },
};

export function OrderHistoryTable({ orders, totalCount, totalPages, currentPage, pageSize }: OrderHistoryTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  
  const [isPending, startTransition] = useTransition();
  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");
  const [debouncedSearch] = useDebounce(searchTerm, 500);
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all");
  const [paymentFilter, setPaymentFilter] = useState(searchParams.get("payment") || "all");
  const [typeFilter, setTypeFilter] = useState(searchParams.get("type") || "all");
  const [dateFrom, setDateFrom] = useState(searchParams.get("from") || "");
  const [dateTo, setDateTo] = useState(searchParams.get("to") || "");
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [selectedOrders, setSelectedOrders] = useState<string[]>([]);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const currentSearch = searchParams.get("search") || "";
    const currentStatus = searchParams.get("status") || "all";
    const currentFrom = searchParams.get("from") || "";
    const currentTo = searchParams.get("to") || "";
    
    if (
      debouncedSearch === currentSearch && 
      statusFilter === currentStatus &&
      paymentFilter === (searchParams.get("payment") || "all") &&
      typeFilter === (searchParams.get("type") || "all") &&
      dateFrom === currentFrom &&
      dateTo === currentTo &&
      pageSize === Number(searchParams.get("pageSize") || 25)
    ) return;

    const params = new URLSearchParams(searchParams.toString());
    
    if (debouncedSearch) params.set("search", debouncedSearch);
    else params.delete("search");

    if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
    else params.delete("status");

    if (paymentFilter !== "all") params.set("payment", paymentFilter);
    else params.delete("payment");

    if (typeFilter !== "all") params.set("type", typeFilter);
    else params.delete("type");

    if (dateFrom) params.set("from", dateFrom);
    else params.delete("from");

    if (dateTo) params.set("to", dateTo);
    else params.delete("to");

    params.set("page", "1"); 

    params.set("pageSize", String(pageSize));
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  }, [debouncedSearch, statusFilter, paymentFilter, typeFilter, dateFrom, dateTo, pageSize, pathname, router, searchParams]);

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", newPage.toString());
    setSelectedOrders([]);
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const exportToCSV = () => {
    const selectedData = orders.filter(o => selectedOrders.includes(o.id));
    if (selectedData.length === 0) return;

    const headers = ["Date", "Time", "Order ID", "Type", "Customer Name", "Customer Phone", "Status", "Payment Status", "Payment Method", "Source", "Subtotal", "Delivery Fee", "Discount", "Total"];
    const rows = selectedData.map(o => [
      o.createdAt ? format(new Date(o.createdAt), "yyyy-MM-dd") : "",
      o.createdAt ? format(new Date(o.createdAt), "HH:mm:ss") : "",
      o.id,
      o.orderType,
      o.customerName || "Walk-in",
      o.customerPhone || "",
      o.status,
      o.paymentStatus,
      o.paymentMethod,
      o.source,
      o.subtotal,
      o.deliveryFee,
      o.discountAmount,
      o.totalAmount
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map(e => e.map(item => {
        const value = String(item ?? "");
        const safeValue = /^[=+@\-\t\r]/.test(value) ? `'${value}` : value;
        return `"${safeValue.replace(/"/g, '""')}"`;
      }).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `orders_export_${format(new Date(), "yyyyMMdd_HHmmss")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportFilteredReport = async () => {
    setIsExporting(true);
    try {
      const result = await exportOrderHistoryCsv({ from: dateFrom || undefined, to: dateTo || undefined, status: statusFilter, paymentStatus: paymentFilter, orderType: typeFilter, search: debouncedSearch });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `order_report_${format(new Date(), "yyyyMMdd_HHmmss")}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${result.count} orders${result.truncated ? " (first 10,000 rows; narrow the date range for the rest)" : ""}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export report.");
    } finally {
      setIsExporting(false);
    }
  };

  const selectedOnPage = orders.filter((order) => selectedOrders.includes(order.id));
  const selectedDateRange: DateRange | undefined = dateFrom || dateTo
    ? { from: dateFrom ? parseISO(dateFrom) : undefined, to: dateTo ? parseISO(dateTo) : undefined }
    : undefined;
  const formattedDateRange = dateFrom && dateTo
    ? `${format(parseISO(dateFrom), "MMM d, yyyy")} – ${format(parseISO(dateTo), "MMM d, yyyy")}`
    : dateFrom
      ? `From ${format(parseISO(dateFrom), "MMM d, yyyy")}`
      : dateTo
        ? `Until ${format(parseISO(dateTo), "MMM d, yyyy")}`
        : "All dates";
  const hasFilters = Boolean(searchTerm || statusFilter !== "all" || paymentFilter !== "all" || typeFilter !== "all" || dateFrom || dateTo);
  const clearFilters = () => {
    setSearchTerm(""); setStatusFilter("all"); setPaymentFilter("all"); setTypeFilter("all"); setDateFrom(""); setDateTo("");
  };

  return (
    <div className="space-y-4">
      {/* Compact, consistently sized filter toolbar */}
      <div className="space-y-3 rounded-lg border bg-card p-3">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(220px,1.8fr)_repeat(3,minmax(140px,1fr))]">
          <div className="relative min-w-0">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search order ID, customer, or phone" className="h-9 pl-9" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-full"><SelectValue placeholder="All statuses" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem><SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="approved">Approved</SelectItem><SelectItem value="preparing">Preparing</SelectItem>
              <SelectItem value="ready_for_pickup">Ready for pickup</SelectItem><SelectItem value="delayed">Delayed</SelectItem>
              <SelectItem value="out_for_delivery">Out for delivery</SelectItem><SelectItem value="delivered">Delivered</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem><SelectItem value="cancelled">Cancelled</SelectItem>
              <SelectItem value="cancelled_rejected">Cancelled &amp; rejected</SelectItem>
            </SelectContent>
          </Select>
          <Select value={paymentFilter} onValueChange={setPaymentFilter}>
            <SelectTrigger className="h-9 w-full"><SelectValue placeholder="All payments" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All payments</SelectItem><SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="unpaid">Unpaid</SelectItem><SelectItem value="refunded">Refunded</SelectItem>
              <SelectItem value="collected_by_rider">With rider</SelectItem>
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-9 w-full"><SelectValue placeholder="All types" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem><SelectItem value="delivery">Delivery</SelectItem>
              <SelectItem value="pickup">Pickup</SelectItem><SelectItem value="dine_in">Dine in</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" className="h-9 w-[240px] justify-start text-left font-normal">
                  <CalendarDays className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{formattedDateRange}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto p-0">
                <Calendar mode="range" min={1} resetOnSelect selected={selectedDateRange} numberOfMonths={2} onSelect={(range) => {
                  setDateFrom(range?.from ? format(range.from, "yyyy-MM-dd") : "");
                  setDateTo(range?.to ? format(range.to, "yyyy-MM-dd") : "");
                  if (range?.from && range?.to) setDatePickerOpen(false);
                }} />
                {(dateFrom || dateTo) && <div className="flex justify-end border-t p-2"><Button type="button" variant="ghost" size="sm" onClick={() => { setDateFrom(""); setDateTo(""); }}>Clear dates</Button></div>}
              </PopoverContent>
            </Popover>
            <div className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
              <span>Rows</span>
              <Select value={String(pageSize)} onValueChange={(value) => {
                const params = new URLSearchParams(searchParams.toString());
                params.set("pageSize", value); params.set("page", "1"); setSelectedOrders([]);
                startTransition(() => router.push(`${pathname}?${params.toString()}`));
              }}>
                <SelectTrigger className="h-9 w-[72px]"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="10">10</SelectItem><SelectItem value="25">25</SelectItem><SelectItem value="50">50</SelectItem></SelectContent>
              </Select>
              <span>per page</span>
            </div>
            {hasFilters && <Button type="button" variant="ghost" className="h-9 px-2 text-muted-foreground" onClick={clearFilters}><X className="mr-1 h-4 w-4" />Clear</Button>}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={exportFilteredReport} disabled={isExporting} className="h-9">
            <Download className="mr-2 h-4 w-4" />{isExporting ? "Preparing…" : "Export filtered report"}
          </Button>
        </div>
      </div>

      {selectedOnPage.length > 0 && (
        <div className="bg-primary/5 border border-primary/20 p-3 flex items-center justify-between animate-in fade-in slide-in-from-top-2">
          <span className="text-sm font-semibold text-primary">
            {selectedOnPage.length} order(s) selected on this page
          </span>
          <Button size="sm" onClick={exportToCSV} className="gap-2 h-8">
            <Download className="w-4 h-4" /> Export CSV
          </Button>
        </div>
      )}

      {/* Table */}
      <div className="border border-border/80 bg-card overflow-hidden shadow-sm mt-6">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent bg-muted/20 border-b border-border/60">
                <TableHead className="w-[40px] pl-4">
                  <Checkbox 
                    checked={orders.length > 0 && selectedOrders.length === orders.length}
                    onCheckedChange={(checked) => {
                      if (checked) setSelectedOrders(orders.map(o => o.id));
                      else setSelectedOrders([]);
                    }}
                  />
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Date & Time</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Order ID</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Customer</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Type & Payment</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">Amount</TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.length === 0 ? (
                <TableRow>
                      <TableCell colSpan={8} className="text-center py-16 text-muted-foreground">
                    <div className="flex flex-col items-center gap-3">
                      <History className="w-10 h-10 text-muted-foreground/30" />
                      {searchTerm || statusFilter !== "all" ? (
                        <>
                          <p className="font-semibold text-sm">No orders match your search</p>
                          <p className="text-xs text-muted-foreground/70">Try adjusting your filters</p>
                          <Button variant="outline" size="sm" onClick={() => { setSearchTerm(""); setStatusFilter("all"); }}>Clear Filters</Button>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-sm">No order history available</p>
                          <p className="text-xs text-muted-foreground/70">Orders placed will appear here.</p>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                orders.map((order) => {
                  const config = statusConfig[order.status] || { label: order.status, className: "" };
                  return (
                    <TableRow 
                      key={order.id} 
                      className={cn(
                        "border-b border-border/60 transition-colors hover:bg-muted/30",
                        isPending && "opacity-50",
                        selectedOrders.includes(order.id) && "bg-primary/5 hover:bg-primary/10"
                      )}
                    >
                      <TableCell className="pl-4">
                        <Checkbox 
                          checked={selectedOrders.includes(order.id)}
                          onCheckedChange={(checked) => {
                            if (checked) setSelectedOrders([...selectedOrders, order.id]);
                            else setSelectedOrders(selectedOrders.filter(id => id !== order.id));
                          }}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="text-sm font-medium">{order.createdAt ? format(new Date(order.createdAt), "MMM d, yyyy") : "—"}</div>
                        <div className="text-xs text-muted-foreground">{order.createdAt ? format(new Date(order.createdAt), "h:mm a") : "—"}</div>
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-sm font-bold text-foreground/80">#{order.id.toUpperCase()}</span>
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-sm">{order.customerName || "Walk-in"}</div>
                        <div className="text-xs text-muted-foreground">{order.customerPhone}</div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5">
                              {order.orderType?.replace("_", " ")}
                            </Badge>
                            <Badge className={cn(
                              "text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 border-0 shadow-sm",
                              order.paymentStatus === "paid" ? "bg-emerald-500 hover:bg-emerald-600 text-white" : "bg-rose-500 hover:bg-rose-600 text-white"
                            )}>
                              {order.paymentStatus}
                            </Badge>
                            <span className="text-[10px] text-muted-foreground">{order.paymentMethod}</span>
                          </div>
                          <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
                            {order.source === 'admin' || order.source === 'system'
                              ? `Via: ${order.creatorRole ? (order.creatorRole.charAt(0).toUpperCase() + order.creatorRole.slice(1)) : 'Admin'} (${order.creatorName || 'POS'})`
                              : `Via: ${order.source.charAt(0).toUpperCase() + order.source.slice(1)}`}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={config.className}>
                          {config.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-bold text-sm">
                        Rs. {order.totalAmount?.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="h-8 w-8 p-0">
                              <span className="sr-only">Open menu</span>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                            <DropdownMenuItem onClick={() => router.push(`/admin/orders/details/${order.id}`)}>
                              <Eye className="mr-2 h-4 w-4" />
                              Details & print receipt
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Pagination */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {totalCount === 0 ? "No orders to show" : `Showing ${((currentPage - 1) * pageSize) + 1}–${Math.min(currentPage * pageSize, totalCount)} of ${totalCount.toLocaleString()} orders`}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={currentPage === 1 || isPending} onClick={() => handlePageChange(1)}>First</Button>
            <Button variant="outline" size="sm" disabled={currentPage === 1 || isPending} onClick={() => handlePageChange(currentPage - 1)}>Previous</Button>
            <span className="text-xs font-medium text-muted-foreground px-2">Page {currentPage} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={currentPage === totalPages || isPending} onClick={() => handlePageChange(currentPage + 1)}>Next</Button>
            <Button variant="outline" size="sm" disabled={currentPage === totalPages || isPending} onClick={() => handlePageChange(totalPages)}>Last</Button>
          </div>
        </div>
    </div>
  );
}
