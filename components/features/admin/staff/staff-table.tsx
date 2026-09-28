"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useState, useTransition, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { ShieldAlert, ShieldCheck, MoreHorizontal, Search, Users, Plus, Pencil, Ban } from "lucide-react";
import { useDebounce } from "use-debounce";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSeparator, DropdownMenuLabel
} from "@/components/ui/dropdown-menu";
import { toggleStaffStatus, type StaffMember } from "@/server/actions/staff";
import { StaffDialog } from "./staff-dialog";
import type { RBACDomain } from "@/lib/auth/rbac";
import { cn } from "@/lib/utils";

// ─── Role display ─────────────────────────────────────────────────────────────

const ROLE_META: Record<string, { label: string; cls: string }> = {
  admin:   { label: "Admin",   cls: "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300"     },
  manager: { label: "Manager", cls: "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300" },
  kitchen: { label: "Kitchen", cls: "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300" },
  waiter:  { label: "Waiter",  cls: "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300"     },
  rider:   { label: "Rider",   cls: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300" },
};

// ─── Permission summary cell ──────────────────────────────────────────────────
// Reads the nested RBAC matrix and renders compact domain+action badges

function PermissionSummary({ staff }: { staff: StaffMember }) {
  if (staff.role === "admin") {
    return (
      <span className="text-xs font-bold text-rose-600 flex items-center gap-1">
        <ShieldAlert className="w-3 h-3" /> Full Access
      </span>
    );
  }

  if (staff.role !== "manager" || !staff.permissions?.permissions) {
    return <span className="text-xs text-muted-foreground">Portal only</span>;
  }

  const matrix = staff.permissions.permissions as Record<string, Record<string, boolean>>;
  const domains: RBACDomain[] = ["orders", "menu", "finance", "coupons", "inventory", "staff", "whatsapp"];

  const granted = domains.filter(d => {
    const domain = matrix[d];
    return domain && Object.values(domain).some(Boolean);
  });

  if (granted.length === 0) {
    return <span className="text-xs text-muted-foreground italic">No permissions set</span>;
  }

  return (
    <div className="flex flex-wrap gap-1 max-w-[220px]">
      {granted.map(d => {
        const domain = matrix[d] as Record<string, boolean>;
        const actions = Object.entries(domain)
          .filter(([, v]) => v)
          .map(([k]) => k[0].toUpperCase()) // R / C / U / D
          .join("");
        return (
          <span
            key={d}
            title={`${d}: ${Object.entries(domain).filter(([,v])=>v).map(([k])=>k).join(", ")}`}
            className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-900/20 dark:text-purple-300 dark:border-purple-800"
          >
            {d.charAt(0).toUpperCase() + d.slice(1)} · {actions}
          </span>
        );
      })}
      {staff.permissions.maxDiscountPercentage > 0 && (
        <span className="text-[9px] font-black px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200">
          Disc {staff.permissions.maxDiscountPercentage}%
        </span>
      )}
    </div>
  );
}

// ─── Main table ───────────────────────────────────────────────────────────────

export function StaffTable({ data, isAdmin }: { data: StaffMember[]; isAdmin: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const [pending, setPending] = useState<string | null>(null);
  const [isTransitioning, startTransition] = useTransition();

  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");
  const [roleFilter, setRoleFilter] = useState(searchParams.get("role") || "all");
  const [debouncedSearch] = useDebounce(searchTerm, 500);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Sync to URL
  useEffect(() => {
    const currentSearch = searchParams.get("search") || "";
    const currentRole = searchParams.get("role") || "all";
    if (debouncedSearch === currentSearch && roleFilter === currentRole) return;
    
    const params = new URLSearchParams(searchParams.toString());
    debouncedSearch ? params.set("search", debouncedSearch) : params.delete("search");
    roleFilter !== "all" ? params.set("role", roleFilter) : params.delete("role");
    params.set("page", "1"); // reset page on filter change
    
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  }, [debouncedSearch, roleFilter, pathname, router, searchParams]);

  // Client-side filtering & pagination
  const filteredData = useMemo(() => {
    return data.filter(staff => {
      const matchesSearch = !debouncedSearch || 
        staff.name.toLowerCase().includes(debouncedSearch.toLowerCase()) || 
        (staff.email && staff.email.toLowerCase().includes(debouncedSearch.toLowerCase()));
      const matchesRole = roleFilter === "all" || staff.role === roleFilter;
      return matchesSearch && matchesRole;
    });
  }, [data, debouncedSearch, roleFilter]);

  const ITEMS_PER_PAGE = 10;
  const currentPage = Number(searchParams.get("page")) || 1;
  const totalPages = Math.ceil(filteredData.length / ITEMS_PER_PAGE) || 1;
  const paginatedData = filteredData.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  const handlePageChange = (page: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", page.toString());
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  };

  const handleToggle = async (staff: StaffMember) => {
    const newStatus = !(staff.isActive ?? false);
    setPending(staff.id);
    const toastId = toast.loading(newStatus ? "Activating..." : "Revoking access...");
    const res = await toggleStaffStatus(staff.id, newStatus);
    setPending(null);

    if (res.success) {
      toast.success(
        newStatus ? `${staff.name} reactivated` : `${staff.name}'s access instantly revoked`,
        { id: toastId }
      );
      router.refresh();
    } else {
      toast.error(res.error || "Failed", { id: toastId });
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="flex flex-1 w-full sm:w-auto items-center gap-2">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search name or email..." 
              className="pl-8 h-9"
              value={searchTerm} 
              onChange={e => setSearchTerm(e.target.value)} 
            />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-[140px] h-9">
              <SelectValue placeholder="All Roles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Roles</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="manager">Manager</SelectItem>
              <SelectItem value="kitchen">Kitchen</SelectItem>
              <SelectItem value="waiter">Waiter</SelectItem>
              <SelectItem value="rider">Rider</SelectItem>
            </SelectContent>
          </Select>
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
                    if (checked) setSelectedIds(paginatedData.map(s => s.id));
                    else setSelectedIds([]);
                  }}
                  aria-label="Select all"
                />
              </TableHead>
              <TableHead className="w-[200px]">Name</TableHead>
              <TableHead className="w-[90px]">Role</TableHead>
              <TableHead className="w-[200px]">Contact</TableHead>
              <TableHead>Permissions</TableHead>
              <TableHead className="w-[130px]">Status</TableHead>
              {isAdmin && <TableHead className="text-right w-[60px]">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedData.length === 0 ? (
              <TableRow>
                <TableCell colSpan={isAdmin ? 7 : 6} className="text-center py-16 text-muted-foreground">
                  <div className="flex flex-col items-center gap-3">
                    <Users className="w-10 h-10 text-muted-foreground/30" />
                    {searchTerm || roleFilter !== "all" ? (
                      <>
                        <p className="font-semibold text-sm">No staff members match your filters</p>
                        <Button variant="outline" size="sm" onClick={() => { setSearchTerm(""); setRoleFilter("all"); }}>Clear Filters</Button>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold text-sm">No staff members found</p>
                        {isAdmin && (
                          <StaffDialog isAdmin={isAdmin}>
                            <Button size="sm" className="gap-2 mt-2">
                              <Plus className="w-4 h-4" /> Add Staff
                            </Button>
                          </StaffDialog>
                        )}
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              paginatedData.map(staff => {
                const meta = ROLE_META[staff.role] ?? { label: staff.role, cls: "" };
                const isLocked = pending === staff.id;
                const isSelected = selectedIds.includes(staff.id);

                return (
                  <TableRow
                    key={staff.id}
                    className={cn(
                      "transition-colors",
                      !staff.isActive && "opacity-50 bg-muted/10",
                      isSelected && "bg-primary/5 hover:bg-primary/10"
                    )}
                  >
                    <TableCell className="pl-4">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={(checked) => {
                          if (checked) setSelectedIds(prev => [...prev, staff.id]);
                          else setSelectedIds(prev => prev.filter(id => id !== staff.id));
                        }}
                        aria-label={`Select ${staff.name}`}
                      />
                    </TableCell>
                    {/* Name */}
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div>
                          <p className="font-bold text-sm leading-tight">{staff.name}</p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">{staff.phone}</p>
                        </div>
                        {staff.role === "admin" && (
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-label="Admin — full access" />
                        )}
                        {staff.role === "manager" && (
                          <ShieldCheck className="w-3.5 h-3.5 text-purple-500 shrink-0" aria-label="Manager — custom permissions" />
                        )}
                      </div>
                    </TableCell>

                    {/* Role */}
                    <TableCell>
                      <Badge variant="outline" className={cn("text-[10px] font-black uppercase tracking-wider border", meta.cls)}>
                        {meta.label}
                      </Badge>
                    </TableCell>

                    {/* Contact */}
                    <TableCell>
                      <div className="text-xs space-y-0.5">
                        {staff.email && (
                          <p className="text-muted-foreground truncate max-w-[180px]">{staff.email}</p>
                        )}
                        {staff.age && (
                          <p className="text-muted-foreground">Age: {staff.age}</p>
                        )}
                      </div>
                    </TableCell>

                    {/* Permissions */}
                    <TableCell>
                      <PermissionSummary staff={staff} />
                    </TableCell>

                    {/* Status toggle */}
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={staff.isActive ?? false}
                          onCheckedChange={() => handleToggle(staff)}
                          disabled={isLocked || (staff.role === "admin" && !isAdmin)}
                          aria-label={`Toggle ${staff.name}`}
                        />
                        <span className={cn(
                          "text-xs font-bold",
                          staff.isActive ? "text-emerald-600" : "text-rose-600"
                        )}>
                          {staff.isActive ? "Active" : "Revoked"}
                        </span>
                      </div>
                    </TableCell>

                    {/* Edit action (admin only) */}
                    {isAdmin && (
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
                            
                            <StaffDialog staff={staff} isAdmin={isAdmin}>
                              <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                                <Pencil className="mr-2 h-4 w-4" />
                                Edit Staff Member
                              </DropdownMenuItem>
                            </StaffDialog>

                            <DropdownMenuSeparator />
                            <DropdownMenuItem 
                              className={staff.isActive ? "text-destructive focus:text-destructive focus:bg-destructive/10" : "text-emerald-600 focus:text-emerald-600 focus:bg-emerald-600/10"}
                              onClick={() => handleToggle(staff)}
                              disabled={isLocked || (staff.role === "admin" && !isAdmin)}
                            >
                              <Ban className="mr-2 h-4 w-4" />
                              {staff.isActive ? "Revoke Access" : "Restore Access"}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Showing {((currentPage - 1) * ITEMS_PER_PAGE) + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filteredData.length)} of {filteredData.length} staff
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={currentPage === 1 || isTransitioning} onClick={() => handlePageChange(currentPage - 1)}>Previous</Button>
            <span className="text-xs font-medium text-muted-foreground px-2">Page {currentPage} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={currentPage === totalPages || isTransitioning} onClick={() => handlePageChange(currentPage + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}
