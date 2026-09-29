"use server";

import { db } from "@/database/db";
import { orders, users, registerShifts, orderItems, orderStatusEnum } from "@/database/schema";
import { requireAdmin, requireManagerPermission } from "@/lib/auth/session";
import { desc, eq, or, ilike, sql, and, gte, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const orderHistoryFilters = z.object({
  page: z.number().int().min(1).max(100_000).default(1),
  search: z.string().max(120).default(""),
  status: z.union([z.enum(orderStatusEnum.enumValues), z.literal("all")]).default("all"),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export type OrderHistoryRow = Pick<typeof orders.$inferSelect,
  "id" | "customerName" | "customerPhone" | "orderType" | "status" | "paymentStatus" | "paymentMethod" | "source" | "subtotal" | "deliveryFee" | "discountAmount" | "totalAmount" | "tableId" | "tableNumber" | "deliveryAddress" | "deliveryNotes" | "createdAt" | "updatedAt" | "riderId" | "waiterId" | "waiterName" | "voidReason" | "rejectionReason" | "delayReason" | "createdById"
> & { creatorRole: typeof users.$inferSelect.role | null; creatorName: string | null };

export interface GetOrderHistoryParams {
  page?: number;
  search?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function getOrderHistory({ page = 1, search = "", status = "all", dateFrom, dateTo }: GetOrderHistoryParams = {}) {
  const session = await requireManagerPermission("orders", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = orderHistoryFilters.safeParse({ page, search, status, dateFrom, dateTo });
  if (!parsed.success) return { success: false as const, error: "Invalid order history filters." };
  ({ page, search, status, dateFrom, dateTo } = parsed.data);

  try {
    const limit = 10;
    const offset = (page - 1) * limit;

    const conditions = [eq(orders.restaurantId, session.restaurantId)];

    if (parsed.data.status !== "all") {
      conditions.push(eq(orders.status, parsed.data.status));
    }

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

    const { alias } = await import("drizzle-orm/pg-core");
    const creatorAlias = alias(users, "creatorAlias");
    const [data, totalCountResult] = await Promise.all([
      db.select({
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
        .orderBy(desc(orders.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ count: sql<number>`count(*)` })
        .from(orders)
        .where(whereClause),
    ]);

    const totalCount = Number(totalCountResult[0].count);
    const totalPages = Math.ceil(totalCount / limit);

    return {
      success: true,
      data,
      totalCount,
      totalPages,
      currentPage: page,
    };
  } catch (error) {
    console.error("Failed to fetch order history:", error);
    return { success: false, error: "Failed to fetch order history." };
  }
}

export async function exportOrderHistoryCsv(input: { from?: string; to?: string; status?: string; search?: string }) {
  const session = await requireManagerPermission("orders", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = orderHistoryFilters.pick({ dateFrom: true, dateTo: true, status: true, search: true }).safeParse({
    dateFrom: input.from, dateTo: input.to, status: input.status ?? "all", search: input.search ?? "",
  });
  if (!parsed.success) return { success: false as const, error: "Invalid report filters." };

  const now = new Date();
  const from = parsed.data.dateFrom ? new Date(`${parsed.data.dateFrom}T00:00:00`) : new Date(now.getTime() - 30 * 86_400_000);
  const to = parsed.data.dateTo ? new Date(`${parsed.data.dateTo}T23:59:59.999`) : now;
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to || to.getTime() - from.getTime() > 93 * 86_400_000) {
    return { success: false as const, error: "Choose a valid date range of 93 days or less." };
  }

  const conditions = [eq(orders.restaurantId, session.restaurantId), gte(orders.createdAt, from), lte(orders.createdAt, to)];
  if (parsed.data.status !== "all") conditions.push(eq(orders.status, parsed.data.status));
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
  const session = await requireAdmin();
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
        }
      },
    });

    if (!order) {
      return { success: false, error: "Order not found" };
    }

    return { success: true, data: order };
  } catch (error) {
    console.error("Failed to fetch order details:", error);
    return { success: false, error: "Failed to fetch order details." };
  }
}

export async function markOrderPaidFromHistory(orderId: string) {
  const session = await requireManagerPermission("finance", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");

  try {
    const activeShift = await db.query.registerShifts.findFirst({
      where: and(eq(registerShifts.status, "open"), eq(registerShifts.restaurantId, session.restaurantId)),
    });

    if (!activeShift) {
      return { success: false, error: "Cannot mark order as paid. No active register shift is open." };
    }

    const result = await db
      .update(orders)
      .set({ paymentStatus: "paid", updatedAt: new Date() })
      .where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId)))
      .returning();

    if (!result.length) return { success: false, error: "Order not found" };

    revalidatePath("/admin/orders/history");
    revalidatePath(`/admin/orders/details/${orderId}`);
    return { success: true };
  } catch (error) {
    console.error("Failed to mark order paid:", error);
    return { success: false, error: "Failed to mark order as paid" };
  }
}
