"use client";

import { useState, useMemo, useCallback, memo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getGlobalUsers,
  getAllRestaurantsForSelect,
  createAdminUser,
  toggleUserActive,
  updateUserRole,
  revokeAllSessions,
  deleteUser,
  type GlobalUser,
} from "@/server/actions/super-admin/users";
import { ImpersonationReasonDialog } from "@/components/features/super-admin/impersonation-reason-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDistanceToNow } from "date-fns";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import {
  MoreHorizontal, UserPlus, Search, Users, ShieldCheck, ShieldOff,
  RefreshCw, Trash2, LogIn, Crown, UserX, UserCheck, Filter, ChevronLeft, ChevronRight,
} from "lucide-react";

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLES = ["admin", "manager", "kitchen", "waiter", "rider", "customer"] as const;

const ROLE_COLORS: Record<string, string> = {
  admin:    "bg-indigo-100 text-indigo-800 border-indigo-200",
  manager:  "bg-violet-100 text-violet-800 border-violet-200",
  kitchen:  "bg-orange-100 text-orange-800 border-orange-200",
  waiter:   "bg-amber-100 text-amber-800 border-amber-200",
  rider:    "bg-emerald-100 text-emerald-800 border-emerald-200",
  customer: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

// ─── Zod Schema ───────────────────────────────────────────────────────────────

const createUserSchema = z.object({
  name:         z.string().min(2, "Name must be at least 2 characters"),
  email:        z.string().email("Invalid email"),
  phone:        z.string().min(7, "Phone must be at least 7 digits"),
  password:     z.string().min(12, "Password must be at least 12 characters"),
  restaurantId: z.string().min(1, "Select a restaurant"),
  role:         z.enum(["admin", "manager"]),
});

type CreateUserFormValues = z.infer<typeof createUserSchema>;

// ─── Component ────────────────────────────────────────────────────────────────

export function UsersClient() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [impersonationTarget, setImpersonationTarget] = useState<{ id: string; name: string } | null>(null);

  const queryKey = useMemo(
    () => ["super-admin", "global-users", search, roleFilter, tenantFilter, page],
    [search, roleFilter, tenantFilter, page]
  );

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => getGlobalUsers({ search, roleFilter, tenantFilter, page, pageSize: 20 }),
    staleTime: 2 * 60 * 1000,
    placeholderData: (prev) => prev,
  });

  const { data: restaurants } = useQuery({
    queryKey: ["super-admin", "restaurants-select"],
    queryFn: getAllRestaurantsForSelect,
    staleTime: 10 * 60 * 1000,
  });

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["super-admin", "global-users"] });
  }, [queryClient]);

  const toggleActiveMutation = useMutation({
    mutationFn: ({ userId, isActive }: { userId: string; isActive: boolean }) =>
      toggleUserActive(userId, isActive),
    onSuccess: (_, { isActive }) => {
      toast.success(isActive ? "User activated" : "User suspended. All sessions revoked.");
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const roleChangeMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      updateUserRole(userId, role),
    onSuccess: () => { toast.success("Role updated. User must re-login."); invalidate(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const revokeMutation = useMutation({
    mutationFn: (userId: string) => revokeAllSessions(userId),
    onSuccess: () => { toast.success("All sessions revoked."); invalidate(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: (userId: string) => deleteUser(userId),
    onSuccess: () => { toast.success("User deactivated and sessions revoked."); invalidate(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const totalPages = Math.ceil((data?.total ?? 0) / 20);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader
          heading="Users"
          description={`${data?.total ?? 0} total users across all tenants`}
        />
        <Button onClick={() => setCreateDialogOpen(true)}>
          <UserPlus className="w-4 h-4 mr-2" />
          Create Admin User
        </Button>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {ROLES.slice(0, 4).map(role => (
          <Card key={role} className="cursor-pointer hover:border-primary/50 transition-colors"
            onClick={() => setRoleFilter(roleFilter === role ? "all" : role)}>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-zinc-500 capitalize font-medium">{role}s</p>
                <p className="text-xl font-bold">
                  {data?.users.filter(u => u.role === role).length ?? 0}
                </p>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-xs border ${ROLE_COLORS[role]}`}>
                {role}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <Input
            className="pl-9"
            placeholder="Search by name, phone, or email..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
        <Select value={roleFilter} onValueChange={v => { setRoleFilter(v); setPage(1); }}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="All Roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Roles</SelectItem>
            {ROLES.map(r => <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={tenantFilter} onValueChange={v => { setTenantFilter(v); setPage(1); }}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="All Restaurants" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Restaurants</SelectItem>
            {restaurants?.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-zinc-50/80 text-xs text-zinc-500 uppercase">
                <th className="px-4 py-3 text-left font-medium">User</th>
                <th className="px-4 py-3 text-left font-medium">Role</th>
                <th className="px-4 py-3 text-left font-medium">Restaurant</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-left font-medium">Joined</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 6 }).map((_, j) => (
                      <td key={j} className="px-4 py-3">
                        <Skeleton className="h-5 w-full" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : data?.users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-zinc-400">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                data?.users.map(user => (
                  <UserRow
                    key={user.id}
                    user={user}
                    restaurants={restaurants ?? []}
                    onToggleActive={(active) => toggleActiveMutation.mutate({ userId: user.id, isActive: active })}
                    onChangeRole={(role) => roleChangeMutation.mutate({ userId: user.id, role })}
                    onRevoke={() => revokeMutation.mutate(user.id)}
                    onDelete={() => deleteMutation.mutate(user.id)}
                    onImpersonate={() => user.restaurantId && setImpersonationTarget({ id: user.restaurantId, name: user.restaurantName ?? "selected restaurant" })}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <p className="text-sm text-zinc-500">
              Page {page} of {totalPages} ({data?.total} users)
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Create Admin Dialog */}
      <CreateAdminDialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        restaurants={restaurants ?? []}
        onSuccess={invalidate}
      />
      <ImpersonationReasonDialog restaurantId={impersonationTarget?.id ?? null} restaurantName={impersonationTarget?.name ?? "the selected restaurant"} open={Boolean(impersonationTarget)} onOpenChange={(open) => { if (!open) setImpersonationTarget(null); }} />
    </div>
  );
}

// ─── User Row ─────────────────────────────────────────────────────────────────

const UserRow = memo(function UserRow({
  user, restaurants, onToggleActive, onChangeRole, onRevoke, onDelete, onImpersonate,
}: {
  user: GlobalUser;
  restaurants: { id: string; name: string; slug: string }[];
  onToggleActive: (active: boolean) => void;
  onChangeRole: (role: string) => void;
  onRevoke: () => void;
  onDelete: () => void;
  onImpersonate: () => void;
}) {
  const isSuperAdmin = user.role === "admin" && !user.restaurantId;

  return (
    <tr className="hover:bg-zinc-50/50 transition-colors group">
      <td className="px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-medium text-zinc-900">{user.name}</p>
            {isSuperAdmin && <Crown className="w-3.5 h-3.5 text-amber-500" />}
          </div>
          <p className="text-xs text-zinc-400">{user.email ?? user.phone}</p>
        </div>
      </td>
      <td className="px-4 py-3">
        {isSuperAdmin ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border bg-zinc-900 text-amber-400 border-zinc-700">
            Super Admin
          </span>
        ) : (
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border capitalize ${ROLE_COLORS[user.role]}`}>
            {user.role}
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-zinc-600 text-xs">
        {user.restaurantName ?? <span className="text-zinc-300 italic">Platform</span>}
      </td>
      <td className="px-4 py-3">
        {user.isActive ? (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Active
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" /> Suspended
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-zinc-400 text-xs">
        {user.createdAt ? formatDistanceToNow(new Date(user.createdAt), { addSuffix: true }) : "-"}
      </td>
      <td className="px-4 py-3 text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 transition-opacity h-7 w-7">
              <MoreHorizontal className="w-4 h-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>Actions for {user.name}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {user.restaurantId && (
              <>
                <DropdownMenuItem onClick={onImpersonate}>
                  <LogIn className="w-4 h-4 mr-2 text-indigo-500" />
                  Login as this Tenant
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            {!isSuperAdmin && (
              <>
                <DropdownMenuLabel className="text-xs font-normal text-zinc-400 pt-0">Change Role</DropdownMenuLabel>
                {ROLES.filter(r => r !== user.role && r !== "customer").map(role => (
                  <DropdownMenuItem key={role} onClick={() => onChangeRole(role)} className="capitalize pl-6">
                    → {role}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onClick={onRevoke}>
              <RefreshCw className="w-4 h-4 mr-2 text-amber-500" />
              Revoke All Sessions
            </DropdownMenuItem>
            {!isSuperAdmin && (
              <>
                {user.isActive ? (
                  <DropdownMenuItem onClick={() => onToggleActive(false)} className="text-red-600">
                    <UserX className="w-4 h-4 mr-2" />
                    Suspend Account
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => onToggleActive(true)} className="text-emerald-600">
                    <UserCheck className="w-4 h-4 mr-2" />
                    Restore Account
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onDelete} className="text-red-600 focus:text-red-600">
                  <Trash2 className="w-4 h-4 mr-2" />
                  Deactivate Account
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
    </tr>
  );
});

// ─── Create Admin Dialog ──────────────────────────────────────────────────────

function CreateAdminDialog({
  open, onClose, restaurants, onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  restaurants: { id: string; name: string; slug: string }[];
  onSuccess: () => void;
}) {
  const form = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { name: "", email: "", phone: "", password: "", restaurantId: "", role: "admin" },
  });

  const mutation = useMutation({
    mutationFn: createAdminUser,
    onSuccess: () => {
      toast.success("Admin user created successfully.");
      form.reset();
      onClose();
      onSuccess();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to create user"),
  });

  function onSubmit(values: CreateUserFormValues) {
    mutation.mutate(values);
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="!max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-primary" />
            Create Admin User
          </DialogTitle>
          <DialogDescription>
            Creates a new admin or manager account linked to a restaurant. The user can log in immediately.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem>
                  <FormLabel>Full Name</FormLabel>
                  <FormControl><Input placeholder="Ali Hassan" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="phone" render={({ field }) => (
                <FormItem>
                  <FormLabel>Phone</FormLabel>
                  <FormControl><Input placeholder="+923001234567" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>
            <FormField control={form.control} name="email" render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl><Input type="email" placeholder="admin@restaurant.com" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="password" render={({ field }) => (
              <FormItem>
                <FormLabel>Temporary Password</FormLabel>
                <FormControl><Input type="password" placeholder="Min. 12 characters" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="restaurantId" render={({ field }) => (
                <FormItem>
                  <FormLabel>Restaurant</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger><SelectValue placeholder="Select restaurant" /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {restaurants.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="role" render={({ field }) => (
                <FormItem>
                  <FormLabel>Role</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="manager">Manager</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <DialogFooter className="pt-2">
              <Button variant="outline" type="button" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Creating..." : "Create User"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
