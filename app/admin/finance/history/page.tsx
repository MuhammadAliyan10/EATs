import type { Metadata } from "next";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import Link from "next/link";
import { format } from "date-fns";
import { db } from "@/database/db";
import { registerShifts, users } from "@/database/schema";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";

export const metadata: Metadata = { title: "Register History" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function RegisterHistoryPage({ searchParams }: PageProps) {
  const session = await getSession();
  if (!hasPermission(session, "finance", "read") || !session?.restaurantId) {
    return (
      <div className="p-8">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Access restricted</AlertTitle>
          <AlertDescription>You do not have permission to view this register history.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const params = await searchParams;
  const requestedPage = Number(Array.isArray(params.page) ? params.page[0] : params.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const tenantFilter = eq(registerShifts.restaurantId, session.restaurantId);
  const closedFilter = isNotNull(registerShifts.closedAt);
  const [totalRows] = await db.select({ value: count() }).from(registerShifts).where(
    // Keep every history query restricted to this restaurant.
    and(tenantFilter, closedFilter),
  );
  const total = Number(totalRows?.value ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const shifts = await db
    .select({
      id: registerShifts.id,
      openedAt: registerShifts.openedAt,
      closedAt: registerShifts.closedAt,
      startingFloat: registerShifts.startingFloat,
      expectedCash: registerShifts.expectedCash,
      actualCash: registerShifts.actualCash,
      variance: registerShifts.variance,
      closedByName: users.name,
    })
    .from(registerShifts)
    .leftJoin(users, and(eq(users.id, registerShifts.closedById), eq(users.restaurantId, session.restaurantId)))
    .where(and(tenantFilter, closedFilter))
    .orderBy(desc(registerShifts.closedAt))
    .limit(PAGE_SIZE)
    .offset((currentPage - 1) * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <PageHeader heading="Register History" description="Review closed shifts and compare counted cash with the expected amount." />
      <div className="overflow-x-auto border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Shift</TableHead>
              <TableHead>Starting float</TableHead>
              <TableHead>Expected cash</TableHead>
              <TableHead>Counted cash</TableHead>
              <TableHead>Difference</TableHead>
              <TableHead>Closed by</TableHead>
              <TableHead className="text-right">Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shifts.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No closed shifts yet.</TableCell></TableRow>
            ) : shifts.map((shift) => (
              <TableRow key={shift.id}>
                <TableCell className="min-w-52">
                  <div className="font-medium">{format(new Date(shift.openedAt), "MMM d, yyyy · h:mm a")}</div>
                  <div className="text-xs text-muted-foreground">to {shift.closedAt ? format(new Date(shift.closedAt), "MMM d · h:mm a") : "—"}</div>
                </TableCell>
                <TableCell className="tabular-nums">Rs. {shift.startingFloat.toLocaleString()}</TableCell>
                <TableCell className="tabular-nums">{shift.expectedCash === null ? "—" : `Rs. ${shift.expectedCash.toLocaleString()}`}</TableCell>
                <TableCell className="tabular-nums">{shift.actualCash === null ? "—" : `Rs. ${shift.actualCash.toLocaleString()}`}</TableCell>
                <TableCell className="tabular-nums">
                  {shift.variance === null ? "—" : (
                    <span className={shift.variance < 0 ? "font-semibold text-rose-600" : shift.variance > 0 ? "font-semibold text-emerald-600" : "font-medium text-muted-foreground"}>
                      {shift.variance > 0 ? "+" : ""}Rs. {shift.variance.toLocaleString()}
                    </span>
                  )}
                </TableCell>
                <TableCell>{shift.closedByName || "Unknown"}</TableCell>
                <TableCell className="text-right">
                  <Button asChild variant="outline" size="sm"><Link href={`/admin/finance/history/${shift.id}`}>View details</Link></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{total === 0 ? "No shifts" : `Showing ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, total)} of ${total} shifts`}</span>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm" disabled={currentPage <= 1}>
            <Link aria-disabled={currentPage <= 1} href={`?page=${Math.max(1, currentPage - 1)}`}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Link>
          </Button>
          <span className="min-w-20 text-center">Page {currentPage} of {totalPages}</span>
          <Button asChild variant="outline" size="sm" disabled={currentPage >= totalPages}>
            <Link aria-disabled={currentPage >= totalPages} href={`?page=${Math.min(totalPages, currentPage + 1)}`}>Next<ChevronRight className="ml-1 h-4 w-4" /></Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
