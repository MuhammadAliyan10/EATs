"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { Search, History, Download, MoreHorizontal, Eye, FileText } from "lucide-react";
import { useDebounce } from "use-debounce";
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
  DropdownMenuSeparator,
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

interface OrderHistoryTableProps {
  orders: OrderHistoryRow[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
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

export function OrderHistoryTable({ orders, totalCount, totalPages, currentPage }: OrderHistoryTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  
  const [isPending, startTransition] = useTransition();
  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");
  const [debouncedSearch] = useDebounce(searchTerm, 500);
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all");
  const [dateFrom, setDateFrom] = useState(searchParams.get("from") || "");
  const [dateTo, setDateTo] = useState(searchParams.get("to") || "");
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
      dateFrom === currentFrom &&
      dateTo === currentTo
    ) return;

    const params = new URLSearchParams(searchParams.toString());
    
    if (debouncedSearch) params.set("search", debouncedSearch);
    else params.delete("search");

    if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
    else params.delete("status");

    if (dateFrom) params.set("from", dateFrom);
    else params.delete("from");

    if (dateTo) params.set("to", dateTo);
    else params.delete("to");

    params.set("page", "1"); 

    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  }, [debouncedSearch, statusFilter, dateFrom, dateTo, pathname, router, searchParams]);

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", newPage.toString());
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const exportToCSV = () => {
    const selectedData = orders.filter(o => selectedOrders.includes(o.id));
    if (selectedData.length === 0) return;

    const headers = ["Date", "Time", "Order ID", "Type", "Customer Name", "Customer Phone", "Status", "Payment", "Total"];
    const rows = selectedData.map(o => [
      o.createdAt ? format(new Date(o.createdAt), "yyyy-MM-dd") : "",
      o.createdAt ? format(new Date(o.createdAt), "HH:mm:ss") : "",
      o.id,
      o.orderType,
      o.customerName || "Walk-in",
      o.customerPhone || "",
      o.status,
      o.paymentStatus,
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
      const result = await exportOrderHistoryCsv({ from: dateFrom || undefined, to: dateTo || undefined, status: statusFilter, search: debouncedSearch });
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

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-end sm:items-center justify-between">
        <div className="flex flex-1 w-full sm:w-auto items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search ID, name, or phone..."
              className="pl-8 h-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[150px] h-9">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="delivered">Delivered</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="preparing">Preparing</SelectItem>
              <SelectItem value="out_for_delivery">Out for Delivery</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Input
              type="date"
              className="h-9 w-[130px] text-xs"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
            <span className="text-muted-foreground text-xs font-semibold">to</span>
            <Input
              type="date"
              className="h-9 w-[130px] text-xs"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={exportFilteredReport} disabled={isExporting} className="shrink-0">
          <Download className="mr-2 h-4 w-4" />{isExporting ? "Preparing…" : "Export filtered report"}
        </Button>
      </div>

      {selectedOrders.length > 0 && (
        <div className="bg-primary/5 border border-primary/20 p-3 flex items-center justify-between animate-in fade-in slide-in-from-top-2">
          <span className="text-sm font-semibold text-primary">
            {selectedOrders.length} order(s) selected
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
                        <span className="font-mono text-sm font-bold text-foreground/80">#{order.id.slice(-6).toUpperCase()}</span>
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
                              View Details
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => window.print()}>
                              <FileText className="mr-2 h-4 w-4" />
                              Download Receipt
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
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Showing {((currentPage - 1) * 10) + 1}–{Math.min(currentPage * 10, totalCount)} of {totalCount} orders
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={currentPage === 1 || isPending} onClick={() => handlePageChange(currentPage - 1)}>Previous</Button>
            <span className="text-xs font-medium text-muted-foreground px-2">Page {currentPage} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={currentPage === totalPages || isPending} onClick={() => handlePageChange(currentPage + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}
