"use client";

import { useState, useTransition, useEffect, useMemo } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, Plus, MoreHorizontal, Pencil, Trash2, ArrowUpDown, PackageOpen, ScanText } from "lucide-react";
import { toast } from "sonner";
import { useDebounce } from "use-debounce";

import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { deleteInventoryItem } from "@/server/actions/inventory";
import { InventoryDialogForm } from "./inventory-dialog-form";
import { StockAdjustDialog } from "./stock-adjust-dialog";
import { OcrReceiptDialog } from "./ocr-receipt-dialog";
import { cn } from "@/lib/utils";

interface InventoryTableProps {
  data: any[];
}

export function InventoryTable({ data }: InventoryTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all");
  const [debouncedSearch] = useDebounce(searchTerm, 300);
  
  const [isPending, startTransition] = useTransition();
  const [isFormDialogOpen, setIsFormDialogOpen] = useState(false);
  const [isAdjustDialogOpen, setIsAdjustDialogOpen] = useState(false);
  const [isOcrDialogOpen, setIsOcrDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<any | null>(null);

  const [isAlertOpen, setIsAlertOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkAlertOpen, setIsBulkAlertOpen] = useState(false);

  // Sync to URL
  useEffect(() => {
    const currentSearch = searchParams.get("search") || "";
    const currentStatus = searchParams.get("status") || "all";
    if (debouncedSearch === currentSearch && statusFilter === currentStatus) return;
    
    const params = new URLSearchParams(searchParams.toString());
    debouncedSearch ? params.set("search", debouncedSearch) : params.delete("search");
    statusFilter !== "all" ? params.set("status", statusFilter) : params.delete("status");
    params.set("page", "1"); // reset page on filter change
    
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  }, [debouncedSearch, statusFilter, pathname, router, searchParams]);

  // Client-side filtering
  const filteredData = useMemo(() => {
    return data.filter(item => {
      const matchesSearch = !debouncedSearch || item.itemName.toLowerCase().includes(debouncedSearch.toLowerCase());
      let matchesStatus = true;
      if (statusFilter === "in_stock") matchesStatus = item.stockQuantity > item.lowStockThreshold;
      if (statusFilter === "low_stock") matchesStatus = item.stockQuantity > 0 && item.stockQuantity <= item.lowStockThreshold;
      if (statusFilter === "out_of_stock") matchesStatus = item.stockQuantity === 0;
      
      return matchesSearch && matchesStatus;
    });
  }, [data, debouncedSearch, statusFilter]);

  // Pagination
  const ITEMS_PER_PAGE = 10;
  const currentPage = Number(searchParams.get("page")) || 1;
  const totalPages = Math.ceil(filteredData.length / ITEMS_PER_PAGE) || 1;
  const paginatedData = filteredData.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  const handlePageChange = (page: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", page.toString());
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    startTransition(async () => {
      const res = await deleteInventoryItem(itemToDelete);
      if (res.success) {
        toast.success("Inventory item deleted");
      } else {
        toast.error(res.error || "Failed to delete item");
      }
      setIsAlertOpen(false);
      setItemToDelete(null);
    });
  };

  const confirmBulkDelete = () => {
    if (selectedIds.length === 0) return;
    startTransition(async () => {
      let successCount = 0;
      let errorCount = 0;
      for (const id of selectedIds) {
        const res = await deleteInventoryItem(id);
        if (res.success) successCount++;
        else errorCount++;
      }
      if (successCount > 0) toast.success(`${successCount} inventory item(s) deleted`);
      if (errorCount > 0) toast.error(`Failed to delete ${errorCount} item(s)`);
      setIsBulkAlertOpen(false);
      setSelectedIds([]);
      router.refresh();
    });
  };

  const openDeleteAlert = (id: string) => {
    setItemToDelete(id);
    setIsAlertOpen(true);
  };
  const openEditDialog = (item: any) => {
    setSelectedItem(item);
    setIsFormDialogOpen(true);
  };
  const openCreateDialog = () => {
    setSelectedItem(null);
    setIsFormDialogOpen(true);
  };
  const openAdjustDialog = (item: any) => {
    setSelectedItem(item);
    setIsAdjustDialogOpen(true);
  };

  const getStockStatus = (stock: number, threshold: number) => {
    if (stock === 0) return <Badge variant="destructive">Out of Stock</Badge>;
    if (stock <= threshold) return <Badge variant="outline" className="bg-yellow-500/20 text-yellow-600 dark:text-yellow-400 border-yellow-500">Low Stock</Badge>;
    return <Badge variant="outline" className="bg-green-500/20 text-green-600 dark:text-green-400 border-green-500">In Stock</Badge>;
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div className="flex flex-1 w-full sm:w-auto items-center gap-2">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search inventory..."
              className="pl-8 h-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px] h-9">
              <SelectValue placeholder="All Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="in_stock">In Stock</SelectItem>
              <SelectItem value="low_stock">Low Stock</SelectItem>
              <SelectItem value="out_of_stock">Out of Stock</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {selectedIds.length > 0 && (
            <div className="flex items-center bg-primary/5 border border-primary/20 rounded-md px-2 py-1 gap-2 animate-in fade-in slide-in-from-right-2 mr-2">
              <span className="text-xs font-semibold text-primary px-1">
                {selectedIds.length} selected
              </span>
              <Button size="sm" variant="destructive" className="h-7 text-xs" disabled={isPending} onClick={() => setIsBulkAlertOpen(true)}>
                <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete
              </Button>
            </div>
          )}
          <Button variant="outline" size="sm" onClick={() => setIsOcrDialogOpen(true)} className="h-9 flex-1 sm:flex-none">
            <ScanText className="w-4 h-4 mr-2 text-primary" />
            AI Scan Receipt
          </Button>
          <Button onClick={openCreateDialog} size="sm" className="h-9 flex-1 sm:flex-none">
            <Plus className="w-4 h-4 mr-2" />
            Add Item
          </Button>
        </div>
      </div>

      <div className="border bg-card overflow-hidden shadow-sm">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="w-[40px] pl-4">
                <Checkbox
                  checked={paginatedData.length > 0 && selectedIds.length === paginatedData.length}
                  onCheckedChange={(checked) => {
                    if (checked) setSelectedIds(paginatedData.map(i => i.id));
                    else setSelectedIds([]);
                  }}
                  aria-label="Select all"
                />
              </TableHead>
              <TableHead>Item Name</TableHead>
              <TableHead>Stock Level</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Threshold</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedData.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-0">
                  <div className="flex flex-col items-center gap-4 py-16">
                    <PackageOpen className="w-12 h-12 text-muted-foreground/30" />
                    <div className="text-center">
                      {searchTerm || statusFilter !== "all" ? (
                        <>
                          <p className="font-semibold text-lg text-foreground">No Items Match Filters</p>
                          <Button variant="outline" size="sm" onClick={() => { setSearchTerm(""); setStatusFilter("all"); }} className="mt-4">
                            Clear Filters
                          </Button>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-lg text-foreground">No Inventory Items Found</p>
                          <p className="text-sm mt-1 mb-4">Start tracking your stock by adding your first inventory item.</p>
                          <Button onClick={openCreateDialog} variant="outline" className="gap-2">
                            <Plus className="w-4 h-4" /> Add Item
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              paginatedData.map((item) => {
                const isSelected = selectedIds.includes(item.id);
                return (
                  <TableRow key={item.id} className={cn("transition-colors cursor-pointer", isPending && "opacity-50", isSelected && "bg-primary/5 hover:bg-primary/10")}>
                    <TableCell className="pl-4">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={(checked) => {
                          if (checked) setSelectedIds(prev => [...prev, item.id]);
                          else setSelectedIds(prev => prev.filter(id => id !== item.id));
                        }}
                        aria-label={`Select ${item.itemName}`}
                      />
                    </TableCell>
                    <TableCell className="font-medium">{item.itemName}</TableCell>
                    <TableCell>
                      <span className="font-bold text-lg">{item.stockQuantity}</span>
                      <span className="text-muted-foreground ml-1">{item.unit}</span>
                    </TableCell>
                    <TableCell>
                      {getStockStatus(item.stockQuantity, item.lowStockThreshold)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      &le; {item.lowStockThreshold} {item.unit}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2 items-center">
                        <Button variant="outline" size="sm" onClick={() => openAdjustDialog(item)}>
                          <ArrowUpDown className="w-3 h-3 mr-1" /> Quick Adjust
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="h-8 w-8 p-0">
                              <span className="sr-only">Open menu</span>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Manage Definition</DropdownMenuLabel>
                            <DropdownMenuItem onClick={() => openEditDialog(item)}>
                              <Pencil className="mr-2 h-4 w-4" />
                              Edit Item Details
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem 
                              className="text-destructive focus:text-destructive focus:bg-destructive/10"
                              onClick={() => openDeleteAlert(item.id)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Delete Item
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <p className="text-xs text-muted-foreground">
            Showing {((currentPage - 1) * ITEMS_PER_PAGE) + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filteredData.length)} of {filteredData.length} items
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={currentPage === 1 || isPending} onClick={() => handlePageChange(currentPage - 1)}>Previous</Button>
            <span className="text-xs font-medium text-muted-foreground px-2">Page {currentPage} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={currentPage === totalPages || isPending} onClick={() => handlePageChange(currentPage + 1)}>Next</Button>
          </div>
        </div>
      )}

      <InventoryDialogForm 
        open={isFormDialogOpen} 
        onOpenChange={setIsFormDialogOpen} 
        initialData={selectedItem} 
      />
      
      <StockAdjustDialog 
        open={isAdjustDialogOpen}
        onOpenChange={setIsAdjustDialogOpen}
        item={selectedItem}
      />

      <OcrReceiptDialog
        open={isOcrDialogOpen}
        onOpenChange={setIsOcrDialogOpen}
        inventoryItems={data}
      />

      <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Inventory Item?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to permanently delete this item? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={isPending}>
              {isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isBulkAlertOpen} onOpenChange={setIsBulkAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selectedIds.length} Items?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to permanently delete {selectedIds.length} items? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmBulkDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={isPending}>
              {isPending ? "Deleting..." : `Delete ${selectedIds.length} Items`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
