"use server";

import { db } from "@/database/db";
import { orders, users, registerShifts, orderStatusHistory, orderStatusEnum, orderTypeEnum, paymentStatusEnum, financialEvents } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { desc, eq, or, ilike, sql, and, gte, lte, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { alias } from "drizzle-orm/pg-core";
import { hasPermission } from "@/lib/auth/rbac";

const orderHistoryFilterFields = {
  page: z.number().int().min(1).max(100_000).default(1),
  pageSize: z.union([z.literal(10), z.literal(25), z.literal(50)]).default(25),
  search: z.string().max(120).default(""),
  status: z.union([z.enum(orderStatusEnum.enumValues), z.literal("cancelled_rejected"), z.literal("all")]).default("all"),
  paymentStatus: z.union([z.enum(paymentStatusEnum.enumValues), z.literal("all")]).default("all"),
  orderType: z.union([z.enum(orderTypeEnum.enumValues), z.literal("all")]).default("all"),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
};

function isValidDateRange(dateFrom: string | undefined, dateTo: string | undefined): boolean {
  const isRealDate = (value: string) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  return (!dateFrom || isRealDate(dateFrom)) && (!dateTo || isRealDate(dateTo)) && (!dateFrom || !dateTo || dateFrom <= dateTo);
}

const orderHistoryFilters = z.object(orderHistoryFilterFields)
  .refine(({ dateFrom, dateTo }) => isValidDateRange(dateFrom, dateTo), { message: "Choose a valid date range." });

export type OrderHistoryRow = Pick<typeof orders.$inferSelect,
  "id" | "customerName" | "customerPhone" | "orderType" | "status" | "paymentStatus" | "paymentMethod" | "source" | "subtotal" | "deliveryFee" | "discountAmount" | "totalAmount" | "tableId" | "tableNumber" | "deliveryAddress" | "deliveryNotes" | "createdAt" | "updatedAt" | "riderId" | "waiterId" | "waiterName" | "voidReason" | "rejectionReason" | "delayReason" | "createdById"
> & { creatorRole: typeof users.$inferSelect.role | null; creatorName: string | null };

export interface GetOrderHistoryParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  paymentStatus?: string;
  orderType?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function getOrderHistory({ page = 1, pageSize = 25, search = "", status = "all", paymentStatus = "all", orderType = "all", dateFrom, dateTo }: GetOrderHistoryParams = {}) {
  const session = await requireManagerPermission("orders", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = orderHistoryFilters.safeParse({ page, pageSize, search, status, paymentStatus, orderType, dateFrom, dateTo });
  if (!parsed.success) return { success: false as const, error: "Invalid order history filters." };
  ({ page, pageSize, search, status, paymentStatus, orderType, dateFrom, dateTo } = parsed.data);

  try {
    const limit = pageSize;

    const conditions = [eq(orders.restaurantId, session.restaurantId)];

    if (parsed.data.status === "cancelled_rejected") {
      conditions.push(inArray(orders.status, ["cancelled", "rejected"]));
    } else if (parsed.data.status !== "all") {
      conditions.push(eq(orders.status, parsed.data.status));
    }
    if (parsed.data.paymentStatus !== "all") conditions.push(eq(orders.paymentStatus, parsed.data.paymentStatus));
    if (parsed.data.orderType !== "all") conditions.push(eq(orders.orderType, parsed.data.orderType));

    if (dateFrom) {
      conditions.push(gte(orders.createdAt, new Date(dateFrom)));
    }

    if (dateTo) {
      const endOfDay = new Date(dateTo);
      endOfDay.setHours(23, 59, 59, 999);
      conditions.push(lte(orders.createdAt, endOfDay));
    }

    if (search) {
      const searchPattern = `%${search}%`;
      conditions.push(
        or(
          ilike(orders.id, searchPattern),
          ilike(orders.customerName, searchPattern),
          ilike(orders.customerPhone, searchPattern)
        )!
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const creatorAlias = alias(users, "creatorAlias");
    const readPage = async (pageNumber: number) => db.select({
        id: orders.id,
        customerName: orders.customerName,
        customerPhone: orders.customerPhone,
        orderType: orders.orderType,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        paymentMethod: orders.paymentMethod,
        source: orders.source,
        subtotal: orders.subtotal,
        deliveryFee: orders.deliveryFee,
        discountAmount: orders.discountAmount,
        totalAmount: orders.totalAmount,
        tableId: orders.tableId,
        tableNumber: orders.tableNumber,
        deliveryAddress: orders.deliveryAddress,
        deliveryNotes: orders.deliveryNotes,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
        riderId: orders.riderId,
        waiterId: orders.waiterId,
        waiterName: orders.waiterName,
        voidReason: orders.voidReason,
        rejectionReason: orders.rejectionReason,
        delayReason: orders.delayReason,
        createdById: orders.createdById,
        creatorRole: creatorAlias.role,
        creatorName: creatorAlias.name,
      })
        .from(orders)
        .leftJoin(creatorAlias, eq(orders.createdById, creatorAlias.id))
        .where(whereClause)
        .orderBy(desc(orders.createdAt), desc(orders.id))
        .limit(limit)
        .offset((pageNumber - 1) * limit);
    const [firstPageData, totalCountResult] = await Promise.all([
      readPage(page),
      db.select({ count: sql<number>`count(*)` }).from(orders).where(whereClause),
    ]);
    const totalCount = Number(totalCountResult[0]?.count ?? 0);
    const totalPages = Math.max(1, Math.ceil(totalCount / limit));
    const currentPage = Math.min(page, totalPages);
    const data = currentPage === page ? firstPageData : await readPage(currentPage);

    return {
      success: true,
      data,
      totalCount,
      totalPages,
      currentPage,
      pageSize: limit,
    };
  } catch (error) {
    console.error("Failed to fetch order history:", error);
    return { success: false, error: "Failed to fetch order history." };
  }
}

export async function exportOrderHistoryCsv(input: { from?: string; to?: string; status?: string; paymentStatus?: string; orderType?: string; search?: string }) {
  const session = await requireManagerPermission("orders", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const exportFilters = z.object(orderHistoryFilterFields).pick({ dateFrom: true, dateTo: true, status: true, paymentStatus: true, orderType: true, search: true })
    .refine(({ dateFrom, dateTo }) => isValidDateRange(dateFrom, dateTo), { message: "Choose a valid date range." });
  const parsed = exportFilters.safeParse({
    dateFrom: input.from, dateTo: input.to, status: input.status ?? "all", paymentStatus: input.paymentStatus ?? "all", orderType: input.orderType ?? "all", search: input.search ?? "",
  });
  if (!parsed.success) return { success: false as const, error: "Invalid report filters." };

  const now = new Date();
  const from = parsed.data.dateFrom ? new Date(`${parsed.data.dateFrom}T00:00:00`) : new Date(now.getTime() - 30 * 86_400_000);
  const to = parsed.data.dateTo ? new Date(`${parsed.data.dateTo}T23:59:59.999`) : now;
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to || to.getTime() - from.getTime() > 93 * 86_400_000) {
    return { success: false as const, error: "Choose a valid date range of 93 days or less." };
  }

  const conditions = [eq(orders.restaurantId, session.restaurantId), gte(orders.createdAt, from), lte(orders.createdAt, to)];
  if (parsed.data.status === "cancelled_rejected") {
    conditions.push(inArray(orders.status, ["cancelled", "rejected"]));
  } else if (parsed.data.status !== "all") {
    conditions.push(eq(orders.status, parsed.data.status));
  }
  if (parsed.data.paymentStatus !== "all") conditions.push(eq(orders.paymentStatus, parsed.data.paymentStatus));
  if (parsed.data.orderType !== "all") conditions.push(eq(orders.orderType, parsed.data.orderType));
  if (parsed.data.search) {
    const pattern = `%${parsed.data.search}%`;
    const matching = or(ilike(orders.id, pattern), ilike(orders.customerName, pattern), ilike(orders.customerPhone, pattern));
    if (matching) conditions.push(matching);
  }
  const rows = await db.select({
    id: orders.id, createdAt: orders.createdAt, customerName: orders.customerName, customerPhone: orders.customerPhone,
    orderType: orders.orderType, source: orders.source, status: orders.status, paymentMethod: orders.paymentMethod,
    paymentStatus: orders.paymentStatus, subtotal: orders.subtotal, discountAmount: orders.discountAmount,
    deliveryFee: orders.deliveryFee, totalAmount: orders.totalAmount,
  }).from(orders).where(and(...conditions)).orderBy(desc(orders.createdAt)).limit(10_001);
  const truncated = rows.length > 10_000;
  const quote = (value: string | number | null) => {
    const text = value === null ? "" : String(value);
    const safeText = /^[=+@\-\t\r]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
  };
  const headers = ["Order ID", "Created At", "Customer", "Phone", "Order Type", "Source", "Status", "Payment Method", "Payment Status", "Subtotal", "Discount", "Delivery Fee", "Total"];
  const lines = rows.slice(0, 10_000).map((row) => [
    row.id, row.createdAt?.toISOString() ?? "", row.customerName, row.customerPhone, row.orderType, row.source,
    row.status, row.paymentMethod, row.paymentStatus, row.subtotal, row.discountAmount, row.deliveryFee, row.totalAmount,
  ].map(quote).join(","));
  return { success: true as const, csv: [headers.map(quote).join(","), ...lines].join("\r\n"), count: Math.min(rows.length, 10_000), truncated };
}

export async function getOrderDetails(orderId: string) {
  const session = await requireManagerPermission("orders", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");

  try {
    const order = await db.query.orders.findFirst({
      where: and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId)),
      with: {
        items: true,
        rider: {
          columns: { name: true }
        },
        waiter: {
          columns: { name: true }
        },
        table: {
          columns: { name: true, categoryId: true },
          with: { category: { columns: { name: true } } },
        },
        creator: {
          columns: { name: true, role: true }
        },
      },
    });

    if (!order) {
      return { success: false, error: "Order not found" };
    }

    const actor = alias(users, "statusHistoryActor");
    const statusHistory = await db.select({
      id: orderStatusHistory.id,
      fromStatus: orderStatusHistory.fromStatus,
      toStatus: orderStatusHistory.toStatus,
      source: orderStatusHistory.source,
      createdAt: orderStatusHistory.createdAt,
      actorName: actor.name,
      actorRole: actor.role,
    }).from(orderStatusHistory)
      .innerJoin(orders, eq(orderStatusHistory.orderId, orders.id))
      .leftJoin(actor, eq(orderStatusHistory.changedBy, actor.id))
      .where(and(eq(orderStatusHistory.orderId, order.id), eq(orders.restaurantId, session.restaurantId)))
      .orderBy(desc(orderStatusHistory.createdAt));

    const canViewRefundLedger = hasPermission(session, "finance", "read") || hasPermission(session, "finance", "update");
    const paymentSummary = canViewRefundLedger
      ? (await db.select({
          paidAmount: sql<number>`COALESCE(SUM(CASE WHEN ${financialEvents.type} = 'payment' AND ${financialEvents.direction} = 'in' THEN ${financialEvents.amount} ELSE 0 END), 0)::int`,
          refundedAmount: sql<number>`COALESCE(SUM(CASE WHEN ${financialEvents.type} = 'refund' AND ${financialEvents.direction} = 'out' THEN ${financialEvents.amount} ELSE 0 END), 0)::int`,
        }).from(financialEvents).where(and(
          eq(financialEvents.restaurantId, session.restaurantId),
          eq(financialEvents.orderId, order.id),
        )))[0]
      : null;

    return {
      success: true,
      data: {
        ...order,
        statusHistory,
        paymentSummary: paymentSummary ? {
          paidAmount: Number(paymentSummary.paidAmount),
          refundedAmount: Number(paymentSummary.refundedAmount),
          refundableAmount: Math.max(0, Number(paymentSummary.paidAmount) - Number(paymentSummary.refundedAmount)),
        } : null,
      },
    };
  } catch (error) {
    console.error("Failed to fetch order details:", error);
    return { success: false, error: "Failed to fetch order details." };
  }
}

export async function markOrderPaidFromHistory(orderId: string) {
  const session = await requireManagerPermission("finance", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");

  try {
    const result = await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${`register:${session.restaurantId}`}))`);
      const [activeShift] = await tx.select({ id: registerShifts.id }).from(registerShifts).where(and(
        eq(registerShifts.status, "open"), eq(registerShifts.restaurantId, session.restaurantId!),
      )).limit(1);
      if (!activeShift) return { success: false as const, error: "Cannot mark order as paid. No active register shift is open." };
      const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId!))).limit(1).for("update");
      if (order?.paymentStatus === "paid") return { success: true as const, alreadyPaid: true };
      if (!order || order.paymentStatus !== "unpaid" || ["cancelled", "rejected"].includes(order.status)) return { success: false as const, error: order ? "This order is not eligible to be marked as paid." : "Order not found" };
      if (order.totalAmount > 0) await tx.insert(financialEvents).values({
        restaurantId: session.restaurantId!, orderId: order.id, shiftId: activeShift.id,
        type: "payment", direction: "in", amount: order.totalAmount, paymentMethod: order.paymentMethod,
        idempotencyKey: `order-payment:${order.id}`, recordedBy: session.id,
      }).onConflictDoNothing();
      const [updated] = await tx.update(orders).set({ paymentStatus: "paid", updatedAt: new Date() })
        .where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId!), eq(orders.paymentStatus, "unpaid")))
        .returning({ id: orders.id });
      if (updated) return { success: true as const, alreadyPaid: false };
      const [existing] = await tx.select({ paymentStatus: orders.paymentStatus }).from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId!))).limit(1);
      if (existing?.paymentStatus === "paid") return { success: true as const, alreadyPaid: true };
      return { success: false as const, error: existing ? "This order is not eligible to be marked as paid." : "Order not found" };
    });
    if (!result.success) return result;
    if (result.alreadyPaid) return result;

    revalidatePath("/admin/orders/history");
    revalidatePath(`/admin/orders/details/${orderId}`);
    return { success: true };
  } catch (error) {
    console.error("Failed to mark order paid:", error);
    return { success: false, error: "Failed to mark order as paid" };
  }
}
