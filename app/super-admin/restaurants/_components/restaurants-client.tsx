"use client";

import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getRestaurants, toggleRestaurantStatus, bulkToggleRestaurants } from "@/server/actions/super-admin/restaurants";
import { impersonateTenantAdmin } from "@/server/actions/super-admin/users";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { RestaurantDialog } from "./restaurant-dialog";
import { TenantOnboardingWizard } from "@/components/features/super-admin/tenant-onboarding-wizard";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Search, MoreHorizontal, Edit, CheckCircle2, XCircle, UserPlus2, LogIn } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function RestaurantsClient() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [onboardWizardOpen, setOnboardWizardOpen] = useState(false);
  const itemsPerPage = 10;

  const { data: restaurants = [], isLoading } = useQuery({
    queryKey: ["super-admin", "restaurants"],
    queryFn: () => getRestaurants(),
    staleTime: 5 * 60 * 1000,
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => toggleRestaurantStatus(id, isActive),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["super-admin", "restaurants"] });
      toast.success("Status updated");
    },
    onError: (err: any) => toast.error(err.message || "Failed to update status")
  });

  const bulkToggleMutation = useMutation({
    mutationFn: ({ ids, isActive }: { ids: string[]; isActive: boolean }) => bulkToggleRestaurants(ids, isActive),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["super-admin", "restaurants"] });
      setSelectedIds(new Set());
      toast.success("Bulk status updated");
    },
    onError: (err: any) => toast.error(err.message || "Failed to bulk update")
  });

  // Filtering
  const filteredData = useMemo(() => {
    return restaurants.filter(r => 
      r.name?.toLowerCase().includes(search.toLowerCase()) || 
      r.slug?.toLowerCase().includes(search.toLowerCase())
    );
  }, [restaurants, search]);

  // Pagination
  const totalPages = Math.ceil(filteredData.length / itemsPerPage);
  const currentData = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredData.slice(start, start + itemsPerPage);
  }, [filteredData, currentPage]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(currentData.map(r => r.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleSelect = (id: string, checked: boolean) => {
    const newSet = new Set(selectedIds);
    if (checked) newSet.add(id);
    else newSet.delete(id);
    setSelectedIds(newSet);
  };

  if (isLoading) {
    return <RestaurantsSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <PageHeader 
          heading="Tenant Management Hub" 
          description="Manage restaurant access, billing structures, and delivery zones."
        />
        <div className="flex items-center gap-2">
          {selectedIds.size > 0 && (
            <>
              <Button 
                variant="outline" 
                className="text-emerald-600 border-emerald-200"
                onClick={() => bulkToggleMutation.mutate({ ids: Array.from(selectedIds), isActive: true })}
                disabled={bulkToggleMutation.isPending}
              >
                <CheckCircle2 className="mr-2 h-4 w-4" /> Activate ({selectedIds.size})
              </Button>
              <Button 
                variant="outline" 
                className="text-rose-600 border-rose-200"
                onClick={() => bulkToggleMutation.mutate({ ids: Array.from(selectedIds), isActive: false })}
                disabled={bulkToggleMutation.isPending}
              >
                <XCircle className="mr-2 h-4 w-4" /> Deactivate ({selectedIds.size})
              </Button>
            </>
          )}
          <Button onClick={() => setOnboardWizardOpen(true)} className="gap-2">
            <UserPlus2 className="w-4 h-4" />
            Onboard New Tenant
          </Button>
          <RestaurantDialog />
        </div>
      </div>

      <div className="flex items-center space-x-2">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Search by name or slug..." 
            className="pl-8" 
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
          />
        </div>
      </div>

      <div className="border rounded-md bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-zinc-500 uppercase bg-zinc-50 border-b">
              <tr>
                <th className="px-4 py-3 w-10">
                  <Checkbox 
                    checked={currentData.length > 0 && selectedIds.size === currentData.length}
                    onCheckedChange={handleSelectAll}
                  />
                </th>
                <th className="px-4 py-3 font-medium">Tenant</th>
                <th className="px-4 py-3 font-medium">Delivery Setup</th>
                <th className="px-4 py-3 font-medium">Billing</th>
                <th className="px-4 py-3 font-medium text-center">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {currentData.map((restaurant) => {
                // Formatting defaults based on schema structure
                const formValues = {
                  ...restaurant,
                  latitude: Number(restaurant.latitude),
                  longitude: Number(restaurant.longitude),
                  baseDeliveryDistanceKm: Number(restaurant.baseDeliveryDistanceKm),
                  maxDeliveryRadiusKm: Number(restaurant.maxDeliveryRadiusKm),
                  commissionRate: Number(restaurant.commissionRate),
                };

                return (
                  <tr key={restaurant.id} className="hover:bg-zinc-50/50">
                    <td className="px-4 py-3">
                      <Checkbox 
                        checked={selectedIds.has(restaurant.id)}
                        onCheckedChange={(checked) => handleSelect(restaurant.id, checked as boolean)}
                      />
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-900">
                      <div>{restaurant.name}</div>
                      <div className="text-xs text-zinc-500 font-normal">{restaurant.slug}</div>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      <div className="text-xs">Base: {formatCurrency(restaurant.baseDeliveryFee || 0)}</div>
                      <div className="text-xs text-zinc-400">+{formatCurrency(restaurant.extraFeePerKm || 0)}/km</div>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      <div className="text-xs">{restaurant.commissionRate}% Comm.</div>
                      <div className="text-xs text-zinc-400">+{formatCurrency(restaurant.fixedFeePerOrder || 0)}/order</div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Switch 
                        checked={restaurant.isActive ?? false}
                        disabled={toggleMutation.isPending && toggleMutation.variables?.id === restaurant.id}
                        onCheckedChange={(checked) => toggleMutation.mutate({ id: restaurant.id, isActive: checked })}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" className="h-8 w-8 p-0">
                            <span className="sr-only">Open menu</span>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Actions</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() => {
                              impersonateTenantAdmin(restaurant.id)
                                .then(({ redirectTo }) => {
                                  toast.success("Impersonation active.");
                                  router.push(redirectTo);
                                })
                                .catch(e => toast.error(e instanceof Error ? e.message : "Failed"));
                            }}
                          >
                            <LogIn className="mr-2 h-4 w-4 text-indigo-500" /> Login as Tenant
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <RestaurantDialog 
                            initialData={formValues} 
                            trigger={
                              <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="cursor-pointer">
                                <Edit className="mr-2 h-4 w-4" /> Edit Tenant
                              </DropdownMenuItem>
                            } 
                          />
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
              {currentData.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                    No tenants found.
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

      <TenantOnboardingWizard
        open={onboardWizardOpen}
        onClose={() => setOnboardWizardOpen(false)}
      />
    </div>
  );
}

function RestaurantsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center pb-4 border-b">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>

      <div className="flex items-center space-x-2">
        <Skeleton className="h-9 w-96" />
      </div>

      <div className="border rounded-md bg-white">
        <div className="p-4 space-y-4">
          <Skeleton className="h-8 w-full" />
          {[1, 2, 3, 4, 5].map(i => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
