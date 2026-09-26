"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getTransactionHistory } from "@/server/actions/super-admin/history";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";
import { format } from "date-fns";
import { Search, ArrowDownRight, ArrowUpRight, Filter } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function HistoryClient() {
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  const { data: history = [], isLoading } = useQuery({
    queryKey: ["super-admin", "finance", "history"],
    queryFn: () => getTransactionHistory(),
    staleTime: 5 * 60 * 1000,
  });

  // Filtering
  const filteredData = useMemo(() => {
    return history.filter(tx => {
      // Text Search
      const matchSearch = 
        tx.restaurantName?.toLowerCase().includes(search.toLowerCase()) || 
        tx.orderId?.toLowerCase().includes(search.toLowerCase()) ||
        tx.description?.toLowerCase().includes(search.toLowerCase());
      
      // Type Filter (Negative amount in ledger = Platform cut = positive for platform)
      // Positive amount in ledger = Tenant topup/refund
      let matchType = true;
      if (filterType === "revenue") matchType = tx.amount < 0; // Tenant deduction = Platform Revenue
      if (filterType === "payout") matchType = tx.amount > 0; // Tenant credit = Platform Payout

      return matchSearch && matchType;
    });
  }, [history, search, filterType]);

  // Pagination
  const totalPages = Math.ceil(filteredData.length / itemsPerPage);
  const currentData = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredData.slice(start, start + itemsPerPage);
  }, [filteredData, currentPage]);

  if (isLoading) {
    return <HistorySkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <PageHeader 
          heading="Transaction History" 
          description="A complete ledger of every financial event across all tenants."
        />
      </div>

      <div className="flex items-center gap-2">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Search by tenant, order ID, or description..." 
            className="pl-8" 
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
          />
        </div>
        
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="flex items-center gap-2">
              <Filter className="h-4 w-4" />
              {filterType === "all" ? "All Transactions" : filterType === "revenue" ? "Platform Revenue Only" : "Payouts Only"}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={filterType} onValueChange={(val) => { setFilterType(val); setCurrentPage(1); }}>
              <DropdownMenuRadioItem value="all">All Transactions</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="revenue">Platform Revenue (Tenant Debits)</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="payout">Payouts (Tenant Credits)</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="border rounded-md bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-zinc-500 uppercase bg-zinc-50 border-b">
              <tr>
                <th className="px-4 py-3 font-medium">Date & Time</th>
                <th className="px-4 py-3 font-medium">Tenant</th>
                <th className="px-4 py-3 font-medium">Transaction Detail</th>
                <th className="px-4 py-3 font-medium">Order ID</th>
                <th className="px-4 py-3 font-medium text-right">Impact (Platform)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {currentData.map((tx) => {
                // From the platform's perspective:
                // If tenant is debited (tx.amount < 0), platform makes money (Positive Impact)
                const isRevenue = tx.amount < 0; 
                const platformAmount = Math.abs(tx.amount);

                return (
                  <tr key={tx.id} className="hover:bg-zinc-50/50">
                    <td className="px-4 py-3 text-zinc-600 whitespace-nowrap">
                      <div>{format(new Date(tx.createdAt), "MMM dd, yyyy")}</div>
                      <div className="text-xs text-zinc-400">{format(new Date(tx.createdAt), "hh:mm a")}</div>
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-900">
                      <div>{tx.restaurantName}</div>
                      <div className="text-xs text-zinc-500 font-normal">{tx.restaurantSlug}</div>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {tx.description}
                    </td>
                    <td className="px-4 py-3 text-zinc-500">
                      {tx.orderId ? `#${tx.orderId}` : "-"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className={`flex items-center justify-end font-bold ${isRevenue ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {isRevenue ? <ArrowUpRight className="h-4 w-4 mr-1" /> : <ArrowDownRight className="h-4 w-4 mr-1" />}
                        {isRevenue ? "+" : "-"}{formatCurrency(platformAmount)}
                      </div>
                      <div className="text-xs text-zinc-400 mt-0.5">
                        Tenant Bal: {formatCurrency(tx.balanceAfter)}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {currentData.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                    No transactions match your criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between p-4 border-t">
            <div className="text-xs text-zinc-500">
              Showing {(currentPage - 1) * itemsPerPage + 1} to {Math.min(currentPage * itemsPerPage, filteredData.length)} of {filteredData.length} entries
            </div>
            <div className="flex gap-2">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                Previous
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>

      <div className="flex items-center space-x-2">
        <Skeleton className="h-9 w-96" />
        <Skeleton className="h-9 w-32" />
      </div>

      <div className="border rounded-md bg-white">
        <div className="p-4 space-y-4">
          <Skeleton className="h-8 w-full" />
          {[1, 2, 3, 4, 5, 6].map(i => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
