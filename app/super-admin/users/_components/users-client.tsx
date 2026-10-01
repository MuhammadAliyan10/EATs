"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useDebounce } from "use-debounce";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { ArrowLeft, ArrowRight, Building2, KeyRound, Loader2, Search, Shield, UserPlus, Users } from "lucide-react";
import {
  createAdminUser, getAllRestaurantsForSelect, getGlobalUserDetail, getGlobalUsers,
  revokeAllSessions, toggleUserActive, transferUserRestaurant, updateUserRole,
  type CreateAdminUserInput, type GlobalUser,
} from "@/server/actions/super-admin/users";
import { ImpersonationReasonDialog } from "@/components/features/super-admin/impersonation-reason-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { TenantRole } from "@/lib/auth/session";

const roles: TenantRole[] = ["admin", "manager", "kitchen", "waiter", "rider", "customer"];
const roleName: Record<TenantRole, string> = { admin: "Restaurant admin", manager: "Manager", kitchen: "Kitchen", waiter: "Waiter", rider: "Rider", customer: "Customer" };
type Detail = Awaited<ReturnType<typeof getGlobalUserDetail>>;
type RestaurantOption = Awaited<ReturnType<typeof getAllRestaurantsForSelect>>[number];
type UserFilters = Parameters<typeof getGlobalUsers>[0];
type RoleFilter = NonNullable<UserFilters["roleFilter"]>;
type StatusFilter = NonNullable<UserFilters["statusFilter"]>;
type AccountTypeFilter = NonNullable<UserFilters["accountType"]>;
type Change =
  | { kind: "status"; user: Detail; active: boolean }
  | { kind: "role"; user: Detail; role: TenantRole }
  | { kind: "transfer"; user: Detail; restaurantId: string }
  | { kind: "sessions"; user: Detail };

function snapshot(user: Detail) {
  return { role: user.role, restaurantId: user.restaurantId, isActive: user.isActive };
}

function displayDate(date: Date | string | null | undefined) {
  return date ? format(new Date(date), "dd MMM yyyy") : "—";
}

function isTenantRole(value: string): value is TenantRole {
  return roles.some((role) => role === value);
}

export function UsersClient({ initialTenantFilter = "all" }: { initialTenantFilter?: string }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounce(search, 300);
  const [role, setRole] = useState<RoleFilter>("all");
  const [tenant, setTenant] = useState(initialTenantFilter);
  const [city, setCity] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [accountType, setAccountType] = useState<AccountTypeFilter>("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<GlobalUser | null>(null);
  const [change, setChange] = useState<Change | null>(null);
  const [reason, setReason] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [impersonation, setImpersonation] = useState<{ restaurantId: string; name: string } | null>(null);

  const filters = useMemo<UserFilters>(() => ({ search: debouncedSearch, roleFilter: role, tenantFilter: tenant, cityFilter: city, statusFilter: status, accountType, page, pageSize: 20 }), [debouncedSearch, role, tenant, city, status, accountType, page]);
  const listQuery = useQuery({ queryKey: ["super-admin", "global-users", filters], queryFn: () => getGlobalUsers(filters), placeholderData: (previous) => previous, staleTime: 15_000 });
  const restaurantQuery = useQuery({ queryKey: ["super-admin", "users", "restaurants-select"], queryFn: getAllRestaurantsForSelect, staleTime: 60_000 });
  const detailQuery = useQuery({ queryKey: ["super-admin", "global-user-detail", selected?.id], queryFn: () => getGlobalUserDetail(selected!.id), enabled: Boolean(selected), staleTime: 0 });
  const data = listQuery.data;
  const restaurants = restaurantQuery.data ?? [];
  const invalidate = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["super-admin", "global-users"] }),
      client.invalidateQueries({ queryKey: ["super-admin", "global-user-detail"] }),
    ]);
  };

  const actionMutation = useMutation({
    mutationFn: async (requested: Change & { reason: string }) => {
      const expected = snapshot(requested.user);
      if (requested.kind === "status") return toggleUserActive({ userId: requested.user.id, isActive: requested.active, expected, reason: requested.reason });
      if (requested.kind === "role") return updateUserRole({ userId: requested.user.id, nextRole: requested.role, expected, reason: requested.reason });
      if (requested.kind === "transfer") return transferUserRestaurant({ userId: requested.user.id, destinationRestaurantId: requested.restaurantId, expected, reason: requested.reason });
      return revokeAllSessions({ userId: requested.user.id, expected, reason: requested.reason });
    },
    onSuccess: async () => { toast.success("Access change saved and audited."); setChange(null); setReason(""); await invalidate(); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Access change failed."),
  });

  const resetPage = <T extends string>(setter: (value: T) => void) => (value: T) => { setter(value); setPage(1); };
  const openChange = (next: Change) => { setChange(next); setReason(""); };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader heading="Users & Access" description="Manage restaurant and customer accounts. Platform administrators remain isolated from tenant users." />
        <Button onClick={() => setCreateOpen(true)} disabled={restaurantQuery.isError || restaurantQuery.isLoading}><UserPlus className="size-4" /> Add restaurant admin</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Matching accounts" value={data?.total ?? 0} icon={<Users className="size-4" />} />
        <Stat label="Restaurant accounts on this page" value={data?.users.filter((user) => user.role !== "customer").length ?? "—"} icon={<Building2 className="size-4" />} />
        <Stat label="Disabled on this page" value={data?.users.filter((user) => !user.isActive).length ?? "—"} icon={<Shield className="size-4" />} />
      </div>

      <Card><CardContent className="space-y-3 p-4">
        {restaurantQuery.isError && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-destructive"><span>Restaurant filters and account creation could not load.</span><Button size="sm" variant="outline" onClick={() => { void restaurantQuery.refetch(); }}>Retry</Button></div>}
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="w-full xl:w-auto shrink-0">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="h-9 w-full pl-9 xl:w-[320px]" placeholder="Search name, email, phone, or restaurant" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 xl:justify-end">
            <FilterSelect value={city} onValueChange={resetPage(setCity)} placeholder="All cities">
              <SelectItem value="all">All cities</SelectItem>{data?.cities.map((item) => item.slug && <SelectItem key={item.slug} value={item.slug}>{item.name ?? item.slug}</SelectItem>)}
            </FilterSelect>
            <FilterSelect value={tenant} onValueChange={resetPage(setTenant)} placeholder="All restaurants">
              <SelectItem value="all">All restaurants</SelectItem>{restaurants.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
            </FilterSelect>
            <FilterSelect value={role} onValueChange={(value) => { if (value === "all" || isTenantRole(value)) { setRole(value); setPage(1); } }} placeholder="All roles">
              <SelectItem value="all">All roles</SelectItem>{roles.map((item) => <SelectItem key={item} value={item}>{roleName[item]}</SelectItem>)}
            </FilterSelect>
            <FilterSelect value={status} onValueChange={(value) => { if (value === "all" || value === "active" || value === "disabled") { setStatus(value); setPage(1); } }} placeholder="Any status"><SelectItem value="all">Any status</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="disabled">Disabled</SelectItem></FilterSelect>
            <FilterSelect value={accountType} onValueChange={(value) => { if (value === "all" || value === "restaurant" || value === "customer") { setAccountType(value); setPage(1); } }} placeholder="All account types"><SelectItem value="all">All account types</SelectItem><SelectItem value="restaurant">Restaurant</SelectItem><SelectItem value="customer">Customer</SelectItem></FilterSelect>
          </div>
        </div>
      </CardContent></Card>

      <Card>
        <div className="hidden md:block">
          <Table>
            <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Restaurant / City</TableHead><TableHead>Role</TableHead><TableHead>Access</TableHead><TableHead>Created</TableHead><TableHead className="text-right">Manage</TableHead></TableRow></TableHeader>
            <TableBody>
              {listQuery.isLoading ? Array.from({ length: 6 }, (_, index) => <TableRow key={index}><TableCell colSpan={6}><Skeleton className="h-8 w-full" /></TableCell></TableRow>) : data?.users.map((user) => <TableRow key={user.id}>
                <TableCell><div className="font-medium">{user.name}</div><div className="text-muted-foreground">{user.email ?? user.phone}</div></TableCell>
                <TableCell><div>{user.restaurantName ?? "Unknown restaurant"}</div><div className="text-muted-foreground">{user.cityName ?? user.citySlug ?? "City unavailable"}</div></TableCell>
                <TableCell><Badge variant="secondary">{roleName[user.role]}</Badge></TableCell>
                <TableCell><Badge variant={user.isActive ? "default" : "destructive"}>{user.isActive ? "Active" : "Disabled"}</Badge></TableCell>
                <TableCell>{displayDate(user.createdAt)}</TableCell>
                <TableCell className="text-right"><Button variant="outline" size="sm" onClick={() => setSelected(user)}>Manage</Button></TableCell>
              </TableRow>)}
              {!listQuery.isLoading && !listQuery.isError && !data?.users.length && <TableRow><TableCell colSpan={6} className="h-28 text-center text-muted-foreground">No users match these filters.</TableCell></TableRow>}
              {listQuery.isError && <TableRow><TableCell colSpan={6} className="h-28 text-center text-destructive">Unable to load users. <Button variant="link" size="sm" onClick={() => { void listQuery.refetch(); }}>Retry</Button></TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
        <div className="space-y-2 p-3 md:hidden">
          {listQuery.isLoading ? Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-24 w-full" />) : data?.users.map((user) => <UserCard key={user.id} user={user} onManage={() => setSelected(user)} />)}
          {!listQuery.isLoading && !listQuery.isError && !data?.users.length && <p className="py-8 text-center text-sm text-muted-foreground">No users match these filters.</p>}
          {listQuery.isError && <p className="py-8 text-center text-sm text-destructive">Unable to load users. <Button variant="link" size="sm" onClick={() => { void listQuery.refetch(); }}>Retry</Button></p>}
        </div>
        <div className="flex items-center justify-between gap-3 border-t p-3">
          <span className="text-xs text-muted-foreground">{data?.total ?? 0} accounts · page {data?.page ?? page} of {data?.pageCount ?? 1}</span>
          <div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1 || listQuery.isFetching} onClick={() => setPage((value) => value - 1)}><ArrowLeft className="size-4" /><span className="sr-only">Previous page</span></Button><Button variant="outline" size="sm" disabled={!data || page >= data.pageCount || listQuery.isFetching} onClick={() => setPage((value) => value + 1)}><ArrowRight className="size-4" /><span className="sr-only">Next page</span></Button></div>
        </div>
      </Card>

      <UserDetailSheet user={detailQuery.data ?? null} loading={detailQuery.isLoading} error={detailQuery.isError} retry={() => { void detailQuery.refetch(); }} open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }} restaurants={restaurants} onChange={openChange} onImpersonate={(user) => setImpersonation({ restaurantId: user.restaurantId, name: user.restaurantName ?? "this restaurant" })} />
      <SensitiveChangeDialog change={change} reason={reason} setReason={setReason} pending={actionMutation.isPending} onOpenChange={(open) => { if (!open && !actionMutation.isPending) setChange(null); }} onConfirm={() => change && actionMutation.mutate({ ...change, reason })} />
      <CreateAdminDialog open={createOpen} restaurants={restaurants} onOpenChange={setCreateOpen} onCreated={invalidate} />
      <ImpersonationReasonDialog restaurantId={impersonation?.restaurantId ?? null} restaurantName={impersonation?.name ?? "this restaurant"} open={Boolean(impersonation)} onOpenChange={(open) => { if (!open) setImpersonation(null); }} />
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: string | number; icon: React.ReactNode }) {
  return <Card><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div><span className="text-muted-foreground">{icon}</span></CardContent></Card>;
}

function FilterSelect({ value, onValueChange, placeholder, children }: { value: string; onValueChange(value: string): void; placeholder: string; children: React.ReactNode }) {
  return <Select value={value} onValueChange={onValueChange}><SelectTrigger className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 min-w-0"><SelectValue placeholder={placeholder} /></SelectTrigger><SelectContent>{children}</SelectContent></Select>;
}

function UserCard({ user, onManage }: { user: GlobalUser; onManage(): void }) {
  return <div className="rounded-md border p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate font-medium">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.email ?? user.phone}</p></div><Badge variant={user.isActive ? "default" : "destructive"}>{user.isActive ? "Active" : "Disabled"}</Badge></div><div className="mt-2 flex items-center justify-between gap-2"><div className="min-w-0 text-xs text-muted-foreground"><p className="truncate">{user.restaurantName ?? "Unknown restaurant"} · {user.cityName ?? user.citySlug ?? "City unavailable"}</p><p>{roleName[user.role]} · Created {displayDate(user.createdAt)}</p></div><Button variant="outline" size="sm" onClick={onManage}>Manage</Button></div></div>;
}

function UserDetailSheet({ user, loading, error, retry, open, onOpenChange, restaurants, onChange, onImpersonate }: { user: Detail | null; loading: boolean; error: boolean; retry(): void; open: boolean; onOpenChange(open: boolean): void; restaurants: RestaurantOption[]; onChange(change: Change): void; onImpersonate(user: Detail): void }) {
  const [nextRole, setNextRole] = useState<TenantRole | "">("");
  const [destination, setDestination] = useState("");
  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl" aria-describedby="user-detail-description">
    <SheetHeader className="border-b pr-12"><SheetTitle>User access</SheetTitle><SheetDescription id="user-detail-description">Review account details and make audited access changes.</SheetDescription></SheetHeader>
    {loading || (!user && !error) ? <div className="space-y-3 p-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-32 w-full" /></div> : error ? <div className="space-y-3 p-4"><p className="text-sm text-destructive">Could not load account details.</p><Button variant="outline" onClick={retry}>Retry</Button></div> : user ? <div className="space-y-5 p-4">
      <section className="space-y-2"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-lg font-semibold">{user.name}</h3><p className="text-sm text-muted-foreground">{user.email ?? "No email"} · {user.phone}</p></div><Badge variant={user.isActive ? "default" : "destructive"}>{user.isActive ? "Active" : "Disabled"}</Badge></div><div className="grid grid-cols-2 gap-2 rounded-md bg-muted/50 p-3 text-sm"><Info label="Role" value={roleName[user.role]} /><Info label="Restaurant" value={user.restaurantName ?? "Unavailable"} /><Info label="City" value={user.cityName ?? user.citySlug ?? "Unavailable"} /><Info label="Created" value={displayDate(user.createdAt)} /><Info label="Updated" value={displayDate(user.updatedAt)} /><Info label="Restaurant status" value={user.restaurantActive ? "Active" : "Disabled"} /></div>{user.restaurantId && <Link href={`/super-admin/restaurants/${user.restaurantId}`} className="inline-flex text-sm text-primary underline underline-offset-4">Open restaurant profile</Link>}</section>
      <section className="space-y-2"><h3 className="font-semibold">Access controls</h3><p className="text-sm text-muted-foreground">{Array.isArray(user.permissionsSummary) ? user.permissionsSummary.length ? `${user.permissionsSummary.join(" · ")}${user.maxDiscountPercentage ? ` · max discount ${user.maxDiscountPercentage}%` : ""}` : "No manager permissions configured" : user.permissionsSummary}</p>
        <div className="grid gap-2 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="next-role">Change role</Label><div className="flex gap-2"><Select value={nextRole} onValueChange={(value) => { const selectedRole = roles.find((item) => item === value); if (selectedRole) setNextRole(selectedRole); }}><SelectTrigger id="next-role" className="min-w-0"><SelectValue placeholder={roleName[user.role]} /></SelectTrigger><SelectContent>{roles.filter((item) => item !== user.role).map((item) => <SelectItem key={item} value={item}>{roleName[item]}</SelectItem>)}</SelectContent></Select><Button variant="outline" disabled={!nextRole} onClick={() => nextRole && onChange({ kind: "role", user, role: nextRole })}>Update</Button></div></div>
        <div className="space-y-2"><Label htmlFor="destination-restaurant">Move to restaurant</Label><div className="flex gap-2"><Select value={destination} onValueChange={setDestination}><SelectTrigger id="destination-restaurant" className="min-w-0"><SelectValue placeholder="Choose destination" /></SelectTrigger><SelectContent>{restaurants.filter((item) => item.id !== user.restaurantId && item.isActive).map((item) => <SelectItem key={item.id} value={item.id}>{item.name} · {item.citySlug}</SelectItem>)}</SelectContent></Select><Button variant="outline" disabled={!destination} onClick={() => destination && onChange({ kind: "transfer", user, restaurantId: destination })}>Move</Button></div></div></div>
        <div className="flex flex-wrap gap-2 pt-1"><Button variant={user.isActive ? "destructive" : "default"} onClick={() => onChange({ kind: "status", user, active: !user.isActive })}>{user.isActive ? "Disable account" : "Reactivate account"}</Button><Button variant="outline" onClick={() => onChange({ kind: "sessions", user })}><KeyRound className="size-4" /> Revoke all sessions</Button>{user.role === "admin" && user.isActive && user.restaurantActive && <Button variant="outline" onClick={() => onImpersonate(user)}>Impersonate admin</Button>}</div>
        <p className="text-xs text-muted-foreground">Individual sessions and last-login time are not stored. Session revocation forces reauthentication on the next request.</p>
      </section>
      <section className="space-y-2"><h3 className="font-semibold">Recent account activity</h3>{user.activity.length ? <ul className="space-y-2">{user.activity.map((entry, index) => <li key={`${entry.action}-${index}`} className="flex justify-between gap-3 border-b pb-2 text-sm"><span>{entry.action.replaceAll(".", " ")}</span><span className="shrink-0 text-xs text-muted-foreground">{displayDate(entry.createdAt)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">No account-specific audit events recorded.</p>}</section>
    </div> : null}
  </SheetContent></Sheet>;
}

function Info({ label, value }: { label: string; value: string }) { return <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="truncate font-medium">{value}</p></div>; }

function SensitiveChangeDialog({ change, reason, setReason, pending, onOpenChange, onConfirm }: { change: Change | null; reason: string; setReason(value: string): void; pending: boolean; onOpenChange(open: boolean): void; onConfirm(): void }) {
  const title = change?.kind === "status" ? change.active ? "Reactivate account?" : "Disable account?" : change?.kind === "role" ? "Change account role?" : change?.kind === "transfer" ? "Transfer account?" : "Revoke all sessions?";
  const description = change?.kind === "status" ? change.active ? "The user will be able to sign in again. Existing sessions will remain revoked." : "This blocks future sign-in and revokes existing access while preserving order and audit history." : change?.kind === "role" ? "The user’s current session version will be revoked. Operational assignments and last-admin safety are checked on the server." : change?.kind === "transfer" ? "This changes the tenant association, resets manager permissions to the safe default, and revokes existing access." : "This increments the session version. The user must authenticate again on their next request.";
  return <AlertDialog open={Boolean(change)} onOpenChange={onOpenChange}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader><div className="space-y-2"><Label htmlFor="change-reason">Reason (required)</Label><Textarea id="change-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} placeholder="Why is this access change needed?" /><p className="text-right text-xs text-muted-foreground">{reason.trim().length}/300 (minimum 5)</p></div><AlertDialogFooter><AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel><Button variant={change?.kind === "status" && !change.active ? "destructive" : "default"} disabled={pending || reason.trim().length < 5} onClick={onConfirm}>{pending && <Loader2 className="size-4 animate-spin" />}Confirm change</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>;
}

function CreateAdminDialog({ open, restaurants, onOpenChange, onCreated }: { open: boolean; restaurants: RestaurantOption[]; onOpenChange(open: boolean): void; onCreated(): Promise<void> }) {
  const [values, setValues] = useState<CreateAdminUserInput>({ name: "", email: "", phone: "", password: "", restaurantId: "", role: "admin" });
  const mutation = useMutation({ mutationFn: createAdminUser, onSuccess: async () => { toast.success("Restaurant account created."); setValues({ name: "", email: "", phone: "", password: "", restaurantId: "", role: "admin" }); onOpenChange(false); await onCreated(); }, onError: (error) => toast.error(error instanceof Error ? error.message : "Could not create account.") });
  const update = <K extends keyof CreateAdminUserInput>(key: K, value: CreateAdminUserInput[K]) => setValues((current) => ({ ...current, [key]: value }));
  return <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Add restaurant admin or manager</DialogTitle><DialogDescription>Creates a new account using the existing password login system. If this person already has an Eats account, manage and transfer that account instead of creating a duplicate.</DialogDescription></DialogHeader>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Field label="Full name"><Input autoComplete="name" value={values.name} onChange={(event) => update("name", event.target.value)} /></Field>
      <Field label="Phone"><Input autoComplete="tel" value={values.phone} onChange={(event) => update("phone", event.target.value)} /></Field>
      <Field label="Email"><Input type="email" autoComplete="email" value={values.email} onChange={(event) => update("email", event.target.value)} /></Field>
      <Field label="Initial password"><Input type="password" autoComplete="new-password" minLength={12} value={values.password} onChange={(event) => update("password", event.target.value)} /></Field>
      <Field label="Role"><Select value={values.role} onValueChange={(value) => { if (value === "admin" || value === "manager") update("role", value); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="admin">Restaurant admin</SelectItem><SelectItem value="manager">Manager</SelectItem></SelectContent></Select></Field>
      <Field label="Restaurant"><Select value={values.restaurantId} onValueChange={(value) => update("restaurantId", value)}><SelectTrigger><SelectValue placeholder="Select an active restaurant" /></SelectTrigger><SelectContent>{restaurants.filter((item) => item.isActive).map((item) => <SelectItem key={item.id} value={item.id}>{item.name} · {item.citySlug}</SelectItem>)}</SelectContent></Select></Field>
      <div className="col-span-1 sm:col-span-2">
        <p className="text-xs text-muted-foreground">Minimum 12 characters. Passwords are hashed before storage and are never readable afterward; share the initial credential securely.</p>
      </div>
    </div>
    <DialogFooter><Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={mutation.isPending || values.name.trim().length < 2 || !values.email.includes("@") || values.phone.trim().length < 7 || values.password.length < 12 || !values.restaurantId} onClick={() => mutation.mutate(values)}>{mutation.isPending && <Loader2 className="size-4 animate-spin" />}Create account</Button></DialogFooter></DialogContent></Dialog>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }
