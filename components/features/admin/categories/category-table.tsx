"use client";

import { useState, useTransition, useEffect, useMemo } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, Plus, MoreHorizontal, Pencil, Trash2, FolderTree } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toggleCategoryStatus, deleteCategory } from "@/server/actions/categories";
import type { CategoryWithItemCount } from "@/server/actions/categories";
import { CategoryDialogForm } from "./category-dialog-form";
import { cn } from "@/lib/utils";

interface CategoryTableProps {
  data: CategoryWithItemCount[];
}

export function CategoryTable({ data }: CategoryTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all");
  const [debouncedSearch] = useDebounce(searchTerm, 300);
  const [isPending, startTransition] = useTransition();
  
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<CategoryWithItemCount | null>(null);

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
    if (debouncedSearch) params.set("search", debouncedSearch);
    else params.delete("search");
    if (statusFilter !== "all") params.set("status", statusFilter);
    else params.delete("status");
    params.set("page", "1");
    
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  }, [debouncedSearch, statusFilter, pathname, router, searchParams]);

  // Client-side filtering
  const filteredData = useMemo(() => {
    return data.filter((cat) => {
      const matchesSearch = !debouncedSearch || 
        cat.name.toLowerCase().includes(debouncedSearch.toLowerCase()) || 
        cat.slug.toLowerCase().includes(debouncedSearch.toLowerCase());
      
      let matchesStatus = true;
      if (statusFilter === "active") matchesStatus = cat.isActive === true;
      if (statusFilter === "inactive") matchesStatus = cat.isActive === false;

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

  const handleToggleStatus = async (id: string, isActive: boolean) => {
    startTransition(async () => {
      const res = await toggleCategoryStatus(id, isActive);
      if (res.success) {
        toast.success("Category status updated");
      } else {
        toast.error(res.error || "Failed to update status");
      }
    });
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    startTransition(async () => {
      const res = await deleteCategory(itemToDelete);
      if (res.success) {
        toast.success("Category deleted successfully");
      } else {
        if (res.warning) toast.warning(res.warning, { duration: 6000 });
        else toast.error(res.error || "Failed to delete category");
      }
      setIsAlertOpen(false);
      setItemToDelete(null);
    });
  };

  const confirmBulkDelete = () => {
    if (selectedIds.length === 0) return;
    startTransition(async () => {
      let successCount = 0;
      let warningCount = 0;
      let errorCount = 0;
      for (const id of selectedIds) {
        const res = await deleteCategory(id);
        if (res.success) successCount++;
        else if (res.warning) warningCount++;
        else errorCount++;
      }
      if (successCount > 0) toast.success(`${successCount} category(s) deleted`);
      if (warningCount > 0) toast.warning(`${warningCount} category(s) could not be deleted completely`, { duration: 6000 });
      if (errorCount > 0) toast.error(`Failed to delete ${errorCount} category(s)`);
      
      setIsBulkAlertOpen(false);
      setSelectedIds([]);
      router.refresh();
    });
  };

  const openDeleteAlert = (id: string) => {
    setItemToDelete(id);
    setIsAlertOpen(true);
  };

  const openEditDialog = (item: CategoryWithItemCount) => {
    setSelectedItem(item);
    setIsDialogOpen(true);
  };

  const openCreateDialog = () => {
    setSelectedItem(null);
    setIsDialogOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div className="flex flex-1 w-full sm:w-auto items-center gap-2">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search categories..."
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
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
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
          <Button onClick={openCreateDialog} size="sm" className="h-9 w-full sm:w-auto">
            <Plus className="w-4 h-4 mr-2" />
            Add Category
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
              <TableHead className="w-[80px] text-center">Order</TableHead>
              <TableHead>Category Info</TableHead>
              <TableHead className="hidden md:table-cell">Description</TableHead>
              <TableHead className="text-center">Items Count</TableHead>
              <TableHead className="text-center">Active</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedData.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                  <div className="flex flex-col items-center gap-4 py-8">
                    <FolderTree className="w-12 h-12 text-muted-foreground/30" />
                    <div className="text-center">
                      {searchTerm || statusFilter !== "all" ? (
                        <>
                          <p className="font-semibold text-lg text-foreground">No Categories Match Filters</p>
                          <Button variant="outline" size="sm" onClick={() => { setSearchTerm(""); setStatusFilter("all"); }} className="mt-4">
                            Clear Filters
                          </Button>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-lg text-foreground">No Categories Found</p>
                          <p className="text-sm mt-1 mb-4">Create your first category to organize your menu items.</p>
                          <Button onClick={openCreateDialog} variant="outline" className="gap-2">
                            <Plus className="w-4 h-4" /> Create Category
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
                  <TableRow key={item.id} className={cn("transition-colors", isPending && "opacity-50", isSelected && "bg-primary/5 hover:bg-primary/10")}>
                    <TableCell className="pl-4">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={(checked) => {
                          if (checked) setSelectedIds(prev => [...prev, item.id]);
                          else setSelectedIds(prev => prev.filter(id => id !== item.id));
                        }}
                        aria-label={`Select ${item.name}`}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="outline" className="font-mono bg-muted/50 text-muted-foreground">
                        {item.sortOrder}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold">{item.name}</div>
                      <div className="text-xs text-muted-foreground font-mono mt-0.5">/{item.slug}</div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground max-w-[250px] truncate">
                      {item.description || <span className="italic opacity-50">No description</span>}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant={item.itemCount > 0 ? "default" : "secondary"}>
                        {item.itemCount} item{item.itemCount !== 1 && 's'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <Switch 
                        checked={item.isActive ?? false}
                        onCheckedChange={(checked) => handleToggleStatus(item.id, checked)}
                        disabled={isPending}
                      />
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
                          <DropdownMenuItem onClick={() => openEditDialog(item)}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Edit Category
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem 
                            className="text-destructive focus:text-destructive focus:bg-destructive/10"
                            onClick={() => openDeleteAlert(item.id)}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete Category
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

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <p className="text-xs text-muted-foreground">
            Showing {((currentPage - 1) * ITEMS_PER_PAGE) + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filteredData.length)} of {filteredData.length} categories
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={currentPage === 1 || isPending} onClick={() => handlePageChange(currentPage - 1)}>Previous</Button>
            <span className="text-xs font-medium text-muted-foreground px-2">Page {currentPage} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={currentPage === totalPages || isPending} onClick={() => handlePageChange(currentPage + 1)}>Next</Button>
          </div>
        </div>
      )}

      <CategoryDialogForm 
        open={isDialogOpen} 
        onOpenChange={setIsDialogOpen} 
        initialData={selectedItem} 
      />

      <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the category from the database.
              <br/><br/>
              <strong>Note:</strong> You cannot delete a category if it still has active menu items linked to it.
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
            <AlertDialogTitle>Delete {selectedIds.length} Categories?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete {selectedIds.length} categories from the database.
              <br/><br/>
              <strong>Note:</strong> Categories with active menu items linked to them cannot be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmBulkDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={isPending}>
              {isPending ? "Deleting..." : `Delete ${selectedIds.length} Categories`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
