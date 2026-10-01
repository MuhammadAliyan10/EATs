"use server";

import { db } from "@/database/db";
import {
  cities,
  financialEvents,
  orderItems,
  orderStatusEnum,
  orderStatusHistory,
  orderTypeEnum,
  orders,
  paymentStatusEnum,
  restaurants,
  restaurantTables,
  tenantBillingLedger,
  users,
} from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { and, count, desc, eq, gte, ilike, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

const pageSize = 25;
const maxPage = 10_000;
const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});

const filtersSchema = z.object({
  page: z.number().int().min(1).max(maxPage).default(1),
  search: z.string().trim().max(120).default(""),
  restaurant: z.string().trim().max(120).default(""),
  city: z.string().trim().max(120).default("all"),
  status: z.union([z.enum(orderStatusEnum.enumValues), z.literal("all")]).default("all"),
  fulfillment: z.union([z.enum(orderTypeEnum.enumValues), z.literal("all")]).default("all"),
  payment: z.union([z.enum(paymentStatusEnum.enumValues), z.literal("all")]).default("all"),
  range: z.enum(["today", "7d", "30d", "custom"]).default("7d"),
  dateFrom: dateKeySchema.optional(),
  dateTo: dateKeySchema.optional(),
  issuesOnly: z.boolean().default(false),
}).superRefine((value, context) => {
  if (value.search.length === 1) context.addIssue({ code: "custom", path: ["search"], message: "Search must be empty or at least two characters." });
  if (value.restaurant.length === 1) context.addIssue({ code: "custom", path: ["restaurant"], message: "Restaurant search must be empty or at least two characters." });
  if (value.range === "custom") {
    if (!value.dateFrom || !value.dateTo || value.dateFrom > value.dateTo) {
      context.addIssue({ code: "custom", path: ["dateFrom"], message: "Choose a valid start and end date." });
    } else {
      const start = new Date(`${value.dateFrom}T00:00:00.000Z`).getTime();
      const end = new Date(`${value.dateTo}T00:00:00.000Z`).getTime();
      if (end - start > 90 * 86_400_000) context.addIssue({ code: "custom", path: ["dateTo"], message: "Date range cannot exceed 90 days." });
    }
  }
});

export type PlatformOrderFilters = z.input<typeof filtersSchema>;

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required.");
}

function dateKeyInPakistan(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function shiftDateKey(dateKey: string, dayDelta: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + dayDelta);
  return date.toISOString().slice(0, 10);
}

function pakistanDayStart(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00+05:00`);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const visible = phone.replace(/\D/g, "").slice(-4);
  return visible ? `•••• ${visible}` : "••••";
}

function hasIssueExpression() {
  return sql<boolean>`(
    ${orders.status} in ('delayed', 'rejected', 'cancelled')
    or nullif(trim(${orders.delayReason}), '') is not null
    or nullif(trim(${orders.voidReason}), '') is not null
    or ${orders.isWaste} = true
    or (${orders.orderType} = 'delivery' and ${orders.status} = 'out_for_delivery' and ${orders.riderId} is null)
  )`;
}

function isOrderNumberSearch(search: string): boolean {
  return /^[A-Z]{1,4}-\d{5,10}$/i.test(search.trim().replace(/^#/, ""));
}

function resolveDateRange(filters: z.output<typeof filtersSchema>, today: string): { from: Date; toExclusive: Date } {
  const endDay = filters.range === "custom" ? filters.dateTo! : today;
  const startDay = filters.range === "custom"
    ? filters.dateFrom!
    : filters.range === "today" ? today : shiftDateKey(today, filters.range === "7d" ? -6 : -29);
  return { from: pakistanDayStart(startDay), toExclusive: pakistanDayStart(shiftDateKey(endDay, 1)) };
}

/** Platform-wide support list; only returns the columns needed for one visible page. */
export async function getPlatformOrders(input: PlatformOrderFilters = {}) {
  await requireSuperAdmin();
  const parsed = filtersSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Invalid order filters." };

  const filters = parsed.data;
  const today = dateKeyInPakistan(new Date());
  const { from, toExclusive } = resolveDateRange(filters, today);
  const orderNumber = filters.search.trim().replace(/^#/, "").toUpperCase();
  const exactOrderNumberSearch = filters.search.length >= 2 && isOrderNumberSearch(filters.search);
  const conditions = exactOrderNumberSearch ? [] : [gte(orders.createdAt, from), lt(orders.createdAt, toExclusive)];
  if (filters.status !== "all") conditions.push(eq(orders.status, filters.status));
  if (filters.fulfillment !== "all") conditions.push(eq(orders.orderType, filters.fulfillment));
  if (filters.payment !== "all") conditions.push(eq(orders.paymentStatus, filters.payment));
  if (filters.city !== "all") conditions.push(eq(restaurants.citySlug, filters.city));
  if (filters.restaurant.length >= 2) conditions.push(ilike(restaurants.name, `%${escapeLike(filters.restaurant)}%`));
  if (filters.search.length >= 2) {
    const pattern = `%${escapeLike(filters.search)}%`;
    const searchCondition = or(
      ...(exactOrderNumberSearch ? [eq(orders.id, orderNumber)] : [ilike(orders.id, pattern)]),
      ilike(orders.customerName, pattern),
      ilike(orders.customerPhone, pattern),
      ilike(restaurants.name, pattern),
    );
    if (searchCondition) conditions.push(searchCondition);
  }
  if (filters.issuesOnly) conditions.push(hasIssueExpression());
  const where = and(...conditions);
  const pageIndex = filters.page;

  try {
    const [rows, totalRows, citiesRows, metricsRows] = await Promise.all([
      db.select({
        id: orders.id,
        restaurantId: restaurants.id,
        restaurantName: restaurants.name,
        restaurantSlug: restaurants.slug,
        citySlug: restaurants.citySlug,
        cityName: cities.name,
        customerName: orders.customerName,
        customerPhoneMasked: orders.customerPhone,
        fulfillment: orders.orderType,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        total: orders.totalAmount,
        createdAt: orders.createdAt,
        hasIssue: hasIssueExpression(),
      }).from(orders)
        .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
        .leftJoin(cities, eq(restaurants.citySlug, cities.slug))
        .where(where)
        .orderBy(desc(orders.createdAt), desc(orders.id))
        .limit(pageSize + 1)
        .offset((pageIndex - 1) * pageSize),
      db.select({ total: count() }).from(orders)
        .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
        .where(where),
      db.select({ slug: cities.slug, name: cities.name }).from(cities).orderBy(cities.name).limit(1_000),
      db.select({
        ordersToday: sql<number>`count(*) filter (where ${orders.createdAt} >= ${pakistanDayStart(today)} and ${orders.createdAt} < ${pakistanDayStart(shiftDateKey(today, 1))})::int`,
        activeOrders: sql<number>`count(*) filter (where ${orders.status} in ('pending', 'approved', 'preparing', 'ready_for_pickup', 'delayed', 'out_for_delivery'))::int`,
        cancelledRejectedToday: sql<number>`count(*) filter (where ${orders.createdAt} >= ${pakistanDayStart(today)} and ${orders.createdAt} < ${pakistanDayStart(shiftDateKey(today, 1))} and ${orders.status} in ('cancelled', 'rejected'))::int`,
        completedToday: sql<number>`count(*) filter (where ${orders.createdAt} >= ${pakistanDayStart(today)} and ${orders.createdAt} < ${pakistanDayStart(shiftDateKey(today, 1))} and ${orders.status} = 'delivered')::int`,
      }).from(orders),
    ]);
    const total = Number(totalRows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(pageIndex, totalPages);
    const pageRows = currentPage === pageIndex ? rows : await db.select({
      id: orders.id,
      restaurantId: restaurants.id,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
      citySlug: restaurants.citySlug,
      cityName: cities.name,
      customerName: orders.customerName,
      customerPhoneMasked: orders.customerPhone,
      fulfillment: orders.orderType,
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      total: orders.totalAmount,
      createdAt: orders.createdAt,
      hasIssue: hasIssueExpression(),
    }).from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .leftJoin(cities, eq(restaurants.citySlug, cities.slug))
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(pageSize + 1)
      .offset((currentPage - 1) * pageSize);

    return {
      success: true as const,
      data: pageRows.slice(0, pageSize).map((row) => ({ ...row, customerPhoneMasked: maskPhone(row.customerPhoneMasked) })),
      total,
      page: currentPage,
      pageSize,
      totalPages,
      hasNextPage: currentPage < totalPages,
      cities: citiesRows,
      metrics: {
        ordersToday: Number(metricsRows[0]?.ordersToday ?? 0),
        activeOrders: Number(metricsRows[0]?.activeOrders ?? 0),
        cancelledRejectedToday: Number(metricsRows[0]?.cancelledRejectedToday ?? 0),
        completedToday: Number(metricsRows[0]?.completedToday ?? 0),
      },
    };
  } catch (error) {
    console.error("Failed to load platform orders:", error);
    return { success: false as const, error: "Could not load platform orders. Please retry." };
  }
}

/** Lazily loads support detail. No mutating order actions are exposed here. */
export async function getPlatformOrderDetails(orderId: string) {
  await requireSuperAdmin();
  const parsedId = z.string().trim().min(1).max(12).transform((value) => value.toUpperCase()).safeParse(orderId);
  if (!parsedId.success) return { success: false as const, error: "Invalid order number." };

  try {
    const riderUser = alias(users, "rider_user");
    const waiterUser = alias(users, "waiter_user");
    const [order] = await db.select({
      id: orders.id,
      restaurantId: restaurants.id,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
      citySlug: restaurants.citySlug,
      cityName: cities.name,
      restaurantAddress: restaurants.location,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerId: orders.customerId,
      fulfillment: orders.orderType,
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      paymentMethod: orders.paymentMethod,
      subtotal: orders.subtotal,
      discount: orders.discountAmount,
      couponCode: orders.couponCode,
      deliveryFee: orders.deliveryFee,
      total: orders.totalAmount,
      deliveryAddress: orders.deliveryAddress,
      deliveryNotes: orders.deliveryNotes,
      deliveryLatitude: orders.deliveryLatitude,
      deliveryLongitude: orders.deliveryLongitude,
      latitude: orders.latitude,
      longitude: orders.longitude,
      tableNumber: orders.tableNumber,
      tableName: restaurantTables.name,
      riderName: riderUser.name,
      waiterName: waiterUser.name,
      source: orders.source,
      estimatedReadyAt: orders.estimatedReadyAt,
      orderVersion: orders.orderVersion,
      delayReason: orders.delayReason,
      rejectionReason: orders.rejectionReason,
      voidReason: orders.voidReason,
      isWaste: orders.isWaste,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    }).from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .leftJoin(cities, eq(restaurants.citySlug, cities.slug))
      .leftJoin(restaurantTables, eq(orders.tableId, restaurantTables.id))
      .leftJoin(riderUser, eq(orders.riderId, riderUser.id))
      .leftJoin(waiterUser, eq(orders.waiterId, waiterUser.id))
      .where(eq(orders.id, parsedId.data))
      .limit(1);
    if (!order) return { success: false as const, error: "Order not found." };

    const historyActor = alias(users, "platform_order_history_actor");
    const [items, history, payments, billingEntries] = await Promise.all([
      db.select({
        id: orderItems.id,
        itemName: orderItems.itemName,
        variantName: orderItems.variantName,
        quantity: orderItems.quantity,
        unitPrice: orderItems.unitPrice,
        subtotal: orderItems.subtotal,
        selectedAddOns: orderItems.selectedAddOns,
        dealSelections: orderItems.dealSelections,
        specialInstructions: orderItems.specialInstructions,
      }).from(orderItems).where(eq(orderItems.orderId, parsedId.data)).orderBy(orderItems.id),
      db.select({
        id: orderStatusHistory.id,
        fromStatus: orderStatusHistory.fromStatus,
        toStatus: orderStatusHistory.toStatus,
        source: orderStatusHistory.source,
        createdAt: orderStatusHistory.createdAt,
        actorName: historyActor.name,
        actorRole: historyActor.role,
      }).from(orderStatusHistory)
        .leftJoin(historyActor, eq(orderStatusHistory.changedBy, historyActor.id))
        .where(eq(orderStatusHistory.orderId, parsedId.data))
        .orderBy(desc(orderStatusHistory.createdAt), desc(orderStatusHistory.id)),
      db.select({
        id: financialEvents.id,
        type: financialEvents.type,
        direction: financialEvents.direction,
        amount: financialEvents.amount,
        paymentMethod: financialEvents.paymentMethod,
        reference: financialEvents.reference,
        reason: financialEvents.reason,
        recordedAt: financialEvents.recordedAt,
      }).from(financialEvents)
        .where(and(eq(financialEvents.restaurantId, order.restaurantId), eq(financialEvents.orderId, parsedId.data)))
        .orderBy(desc(financialEvents.recordedAt), desc(financialEvents.id)),
      db.select({ id: tenantBillingLedger.id, entryType: tenantBillingLedger.entryType, amount: tenantBillingLedger.amount, description: tenantBillingLedger.description, createdAt: tenantBillingLedger.createdAt })
        .from(tenantBillingLedger)
        .where(and(eq(tenantBillingLedger.restaurantId, order.restaurantId), eq(tenantBillingLedger.orderId, parsedId.data)))
        .orderBy(desc(tenantBillingLedger.createdAt), desc(tenantBillingLedger.id)),
    ]);

    return {
      success: true as const,
      data: {
        ...order,
        items,
        history,
        payments,
        billingEntries,
        mapUrl: order.fulfillment === "delivery" && order.deliveryLatitude && order.deliveryLongitude
          ? `https://maps.google.com/?q=${order.deliveryLatitude},${order.deliveryLongitude}`
          : order.fulfillment === "delivery" && order.latitude !== null && order.longitude !== null
            ? `https://maps.google.com/?q=${order.latitude},${order.longitude}`
            : null,
      },
    };
  } catch (error) {
    console.error("Failed to load platform order detail:", error);
    return { success: false as const, error: "Could not load order details. Please retry." };
  }
}
