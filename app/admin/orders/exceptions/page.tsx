import type { Metadata } from "next";
import { db } from "@/database/db";
import { orders } from "@/database/schema";
import { and, desc, eq, or } from "drizzle-orm";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";
import { getSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { count } from "drizzle-orm";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Order Exceptions",
};

export const dynamic = "force-dynamic";

export default async function ExceptionsLogPage({ searchParams }: PageProps<"/admin/orders/exceptions">) {
  const params = await searchParams;
  const requestedPage = Number(params.page);
  const pageSize = 50;
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const session = await getSession();
  if (!hasPermission(session, "orders", "read")) {
    return (
      <div className="p-8">
        <Alert variant="destructive" className="rounded-none">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Access Restricted</AlertTitle>
          <AlertDescription>
            You do not have permission to view the Orders Exceptions log.
          </AlertDescription>
        </Alert>
      </div>
    );
  }
  if (!session?.restaurantId) {
    return (
      <div className="p-8">
        <Alert variant="destructive" className="rounded-none">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Access Restricted</AlertTitle>
          <AlertDescription>No restaurant context is available for this account.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const where = and(
      eq(orders.restaurantId, session.restaurantId),
      or(eq(orders.status, "cancelled"), eq(orders.status, "rejected"), eq(orders.isWaste, true))
    );
  const [totalRow] = await db.select({ total: count() }).from(orders).where(where);
  const total = Number(totalRow?.total ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pageCount);
  const exceptions = await db
    .select({
      id: orders.id,
      createdAt: orders.createdAt,
      totalAmount: orders.totalAmount,
      status: orders.status,
      voidReason: orders.voidReason,
      rejectionReason: orders.rejectionReason,
      isWaste: orders.isWaste,
    })
    .from(orders)
    .where(where)
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(pageSize)
    .offset((currentPage - 1) * pageSize);

  return (
    <div className="space-y-6">
      <PageHeader
        heading="Exceptions & Voids Log"
        description="Audit log of all cancelled, rejected, or wasted orders for loss prevention."
      />

      <div className="border border-border">
        <Table className="rounded-none">
          <TableHeader>
            <TableRow>
              <TableHead>Order ID</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Void / Rejection Reason</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {exceptions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                  No exceptions found.
                </TableCell>
              </TableRow>
            ) : (
              exceptions.map((order) => {
                const isCancelled = order.status === "cancelled";
                const isRejected = order.status === "rejected";
                const reason = order.voidReason || order.rejectionReason || "No reason provided";

                return (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium">{order.id}</TableCell>
                    <TableCell>
                      {order.createdAt ? format(new Date(order.createdAt), "MMM d, yyyy h:mm a") : "N/A"}
                    </TableCell>
                    <TableCell>Rs. {(order.totalAmount || 0).toLocaleString()}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {isCancelled && <Badge variant="destructive" className="rounded-none">Cancelled</Badge>}
                        {isRejected && <Badge variant="destructive" className="rounded-none">Rejected</Badge>}
                        {order.isWaste && <Badge variant="outline" className="rounded-none border-red-500 text-red-500">Inventory Waste</Badge>}
                        {!isCancelled && !isRejected && !order.isWaste && (
                          <Badge variant="outline" className="rounded-none">{order.status}</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-muted-foreground">{reason}</span>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        {total > pageSize && <div className="flex items-center justify-between border-t p-3 text-sm">
          <span className="text-muted-foreground">Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, total)} of {total}</span>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className={currentPage <= 1 ? "pointer-events-none opacity-50" : undefined}>
              <Link href={`/admin/orders/exceptions?page=${Math.max(1, currentPage - 1)}`} aria-disabled={currentPage <= 1} tabIndex={currentPage <= 1 ? -1 : undefined}>Previous</Link>
            </Button>
            <span>Page {currentPage} of {pageCount}</span>
            <Button asChild variant="outline" size="sm" className={currentPage >= pageCount ? "pointer-events-none opacity-50" : undefined}>
              <Link href={`/admin/orders/exceptions?page=${Math.min(pageCount, currentPage + 1)}`} aria-disabled={currentPage >= pageCount} tabIndex={currentPage >= pageCount ? -1 : undefined}>Next</Link>
            </Button>
          </div>
        </div>}
      </div>
    </div>
  );
}
