// server/actions/finance.ts
"use server";

import { db } from "@/database/db";
import { activityLog, orders, users, restaurants, financialEvents } from "@/database/schema";
import { and, gte, lte, eq, ne, notInArray, or, sql, desc, inArray, isNotNull, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { requireManagerPermission } from "@/lib/auth/session";
import { startOfDay, endOfDay, addDays, differenceInCalendarDays, format, isValid, parseISO } from "date-fns";
import { registerShifts } from "@/database/schema";
import { calculateExpectedCash, calculateVariance } from "@/lib/finance-calculations";
import { revalidatePath } from "next/cache";
import { evaluateFullRefund } from "@/lib/finance/refund-policy";
import { z } from "zod";

export interface FinancialStats {
  orderValue: number;
  grossSales: number;
  totalDiscounts: number;
  totalDeliveryFees: number;
  netRevenue: number;
  totalOrders: number;
  avgOrderValue: number;
  deliveryOrders: number;
  pickupOrders: number;
  dineInOrders: number;
  deliveryRevenue: number;
  pickupRevenue: number;
  dineInRevenue: number;
  unpaidAmount: number;
  paidAmount: number;
  cashWithRiders: number;
}

export interface DailyRevenue {
  date: string;
  orderValue: number;
  netSales: number;
  deliveryFees: number;
  orders: number;
  discounts: number;
}

export interface PaymentBreakdown {
  method: string;
  count: number;
  collected: number;
}

export interface LostOrder {
  id: string;
  customerName: string;
  totalAmount: number;
  orderType: string;
  status: string;
  rejectionReason: string | null;
  delayReason: string | null;
  createdAt: Date | null;
}

export interface UnpaidOrder {
  id: string;
  customerName: string;
  customerPhone: string;
  totalAmount: number;
  paymentMethod: string;
  orderType: string;
  createdAt: Date | null;
  status: string;
  riderId: string | null;
  riderName: string | null;
  waiterId: string | null;
  waiterName: string | null;
}

// ── New: Register Close / Cash Collection ─────────────────────────────────────

/** Customer cash collected by a rider but not yet handed to the restaurant */
export interface RiderCashEntry {
  riderId: string;
  riderName: string;
  orderCount: number;
  totalCash: number;
  orders: { id: string; customerName: string; totalAmount: number; paymentMethod: string }[];
}

/** Cash taken at counter by a waiter that has not been reconciled yet */
export interface WaiterCashEntry {
  waiterId: string;
  waiterName: string;
  orderCount: number;
  totalCash: number;
  orders: { id: string; customerName: string; totalAmount: number; orderType: string }[];
}

/** Per-method breakdown of paid sales */
export interface PaymentMethodTotal {
  method: string;
  paid: number;
  unpaid: number;
  total: number;
  orderCount: number;
}

/** Everything the register-close view needs */
export interface RegisterCloseData {
  /** The current active shift information */
  shift?: { id: string; openedAt: Date; closedAt: Date | null; startingFloat: number; status: string };
  /** Current tenant name, used on the printed shift report. */
  restaurantName?: string;
  /** Total cash that should be in-store (paid Cash + paid COD collected at counter) */
  totalCashPaid: number;
  /** Total digital payments confirmed paid (JazzCash, EasyPaisa, Card, Bank) */
  totalDigitalPaid: number;
  /** Customer cash collected by riders but not yet handed to the restaurant */
  cashWithRiders: number;
  /** Cash taken by waiters at counter (dine-in / pickup, paid = Cash) */
  cashWithWaiters: number;
  /** Per-method totals for the "What came in?" breakdown */
  paymentMethodTotals: PaymentMethodTotal[];
  /** Per-rider breakdown for COD orders */
  riderCash: RiderCashEntry[];
  /** Per-waiter breakdown for counter cash */
  waiterCash: WaiterCashEntry[];
  /** Total of everything that is paid across all methods */
  totalPaidSales: number;
  /** Total value of unpaid credit orders */
  totalUnpaidCredit: number;
}

export interface FinancialSummaryResult {
  stats: FinancialStats;
  dailyRevenue: DailyRevenue[];
  paymentBreakdown: PaymentBreakdown[];
  unpaidOrders: UnpaidOrder[];
  lostOrders: LostOrder[];
  lostRevenue: number;
  registerClose: RegisterCloseData;
}

const ACTIVE_STATUSES = ["pending", "approved", "preparing", "ready_for_pickup", "delayed", "out_for_delivery", "delivered"] as const;
const LOST_STATUSES = ["cancelled", "rejected"] as const;

function isMissingFinancialEventsTable(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth++) {
    if ("code" in current && current.code === "42P01" && "message" in current &&
      typeof current.message === "string" && current.message.includes("financial_events")) return true;
    current = "cause" in current ? current.cause : null;
  }
  return false;
}

export async function getFinancialSummary(params: {
  from?: string;
  to?: string;
} = {}): Promise<{ success: true; data: FinancialSummaryResult } | { success: false; error: string }> {
  const session = await requireManagerPermission("finance", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");

  try {
    const now = new Date();
    const defaultFrom = format(new Date(now.getFullYear(), now.getMonth(), 1), "yyyy-MM-dd");
    const defaultTo = format(now, "yyyy-MM-dd");
    const fromValue = params.from ?? defaultFrom;
    const toValue = params.to ?? defaultTo;
    const isDateOnly = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(parseISO(value)) && format(parseISO(value), "yyyy-MM-dd") === value;
    if (!isDateOnly(fromValue) || !isDateOnly(toValue)) {
      return { success: false, error: "Choose valid start and end dates." };
    }
    const parsedFrom = parseISO(fromValue);
    const parsedTo = parseISO(toValue);
    if (parsedFrom > parsedTo) return { success: false, error: "The start date must be on or before the end date." };
    if (differenceInCalendarDays(parsedTo, parsedFrom) > 365) {
      return { success: false, error: "Choose a date range of 366 days or less." };
    }
    const fromDate = startOfDay(parsedFrom);
    const toDate = endOfDay(parsedTo);

    const rangeCondition = and(
      eq(orders.restaurantId, session.restaurantId),
      gte(orders.createdAt, fromDate),
      lte(orders.createdAt, toDate)
    );

    const activeCondition = and(
      rangeCondition,
      inArray(orders.status, [...ACTIVE_STATUSES]),
      ne(orders.paymentStatus, "refunded")
    );

    // ── Core KPI aggregations (DB does all math) ──────────────────────────────
    const [statsRow] = await db
      .select({
        orderValue:       sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)`,
        grossSales:       sql<number>`COALESCE(SUM(${orders.subtotal}), 0)`,
        totalDiscounts:   sql<number>`COALESCE(SUM(${orders.discountAmount}), 0)`,
        totalDeliveryFees:sql<number>`COALESCE(SUM(${orders.deliveryFee}), 0)`,
        netRevenue:       sql<number>`COALESCE(SUM(${orders.subtotal} - ${orders.discountAmount}), 0)`,
        totalOrders:      sql<number>`COUNT(${orders.id})`,
        avgOrderValue:    sql<number>`COALESCE(AVG(${orders.totalAmount}), 0)`,
        deliveryOrders:   sql<number>`COUNT(CASE WHEN ${orders.orderType} = 'delivery' THEN 1 END)`,
        pickupOrders:     sql<number>`COUNT(CASE WHEN ${orders.orderType} = 'pickup' THEN 1 END)`,
        dineInOrders:     sql<number>`COUNT(CASE WHEN ${orders.orderType} = 'dine_in' THEN 1 END)`,
        deliveryRevenue:  sql<number>`COALESCE(SUM(CASE WHEN ${orders.orderType} = 'delivery' THEN ${orders.totalAmount} ELSE 0 END), 0)`,
        pickupRevenue:    sql<number>`COALESCE(SUM(CASE WHEN ${orders.orderType} = 'pickup' THEN ${orders.totalAmount} ELSE 0 END), 0)`,
        dineInRevenue:    sql<number>`COALESCE(SUM(CASE WHEN ${orders.orderType} = 'dine_in' THEN ${orders.totalAmount} ELSE 0 END), 0)`,
        unpaidAmount:     sql<number>`COALESCE(SUM(CASE WHEN ${orders.paymentStatus} = 'unpaid' THEN ${orders.totalAmount} ELSE 0 END), 0)`,
        paidAmount:       sql<number>`COALESCE(SUM(CASE WHEN ${orders.paymentStatus} = 'paid' THEN ${orders.totalAmount} ELSE 0 END), 0)`,
        cashWithRiders:   sql<number>`COALESCE(SUM(CASE WHEN ${orders.paymentStatus} = 'collected_by_rider' AND ${orders.orderType} = 'delivery' AND ${orders.riderId} IS NOT NULL AND ${orders.paymentMethod} IN ('Cash', 'COD') THEN ${orders.totalAmount} ELSE 0 END), 0)`,
      })
      .from(orders)
      .where(activeCondition);

    // ── Lost revenue (cancelled + rejected in range) ───────────────────────────
    const [lostRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)` })
      .from(orders)
      .where(and(rangeCondition, inArray(orders.status, [...LOST_STATUSES])));

    // ── Daily revenue for range ────────────────────────────────────────────────
    const dailyRevenue = await db
      .select({
        date:      sql<string>`DATE(${orders.createdAt})`,
        orderValue:sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)`,
        netSales:  sql<number>`COALESCE(SUM(${orders.subtotal} - ${orders.discountAmount}), 0)`,
        deliveryFees:sql<number>`COALESCE(SUM(${orders.deliveryFee}), 0)`,
        orders:    sql<number>`COUNT(${orders.id})`,
        discounts: sql<number>`COALESCE(SUM(${orders.discountAmount}), 0)`,
      })
      .from(orders)
      .where(activeCondition)
      .groupBy(sql`DATE(${orders.createdAt})`)
      .orderBy(sql`DATE(${orders.createdAt})`);

    const dailyMap = new Map(dailyRevenue.map((row) => [String(row.date), row]));
    const completeDailyRevenue: DailyRevenue[] = Array.from(
      { length: differenceInCalendarDays(parsedTo, parsedFrom) + 1 },
      (_, index) => {
        const date = format(addDays(parsedFrom, index), "yyyy-MM-dd");
        const row = dailyMap.get(date);
        return {
          date,
          orderValue: Number(row?.orderValue ?? 0),
          netSales: Number(row?.netSales ?? 0),
          deliveryFees: Number(row?.deliveryFees ?? 0),
          orders: Number(row?.orders ?? 0),
          discounts: Number(row?.discounts ?? 0),
        };
      }
    );

    // ── Payment method breakdown ───────────────────────────────────────────────
    const paymentBreakdown = await db
      .select({
        method:  orders.paymentMethod,
        count:   sql<number>`COUNT(${orders.id})`,
        collected: sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)`,
      })
      .from(orders)
      .where(and(activeCondition, eq(orders.paymentStatus, "paid")))
      .groupBy(orders.paymentMethod);

    // ── Unpaid orders ──────────────────────────────────────────────────────────
    const ridersAlias  = alias(users, "ridersAlias");
    const waitersAlias = alias(users, "waitersAlias");

    const unpaidOrders = await db
      .select({
        id:            orders.id,
        customerName:  orders.customerName,
        customerPhone: orders.customerPhone,
        totalAmount:   orders.totalAmount,
        paymentMethod: orders.paymentMethod,
        orderType:     orders.orderType,
        createdAt:     orders.createdAt,
        status:        orders.status,
        riderId:       orders.riderId,
        riderName:     ridersAlias.name,
        waiterId:      orders.waiterId,
        waiterName:    waitersAlias.name,
      })
      .from(orders)
      .leftJoin(ridersAlias,  eq(orders.riderId,  ridersAlias.id))
      .leftJoin(waitersAlias, eq(orders.waiterId, waitersAlias.id))
      .where(and(rangeCondition, eq(orders.paymentStatus, "unpaid"), inArray(orders.status, [...ACTIVE_STATUSES])))
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(5);

    // ── Register Close data ────────────────────────────────────────────────────
    // "Today" for register purposes = the active date range (defaults to today)
    const CASH_METHODS = ["Cash", "COD"] as const;
    const DIGITAL_METHODS = ["JazzCash", "EasyPaisa", "Card", "Bank"] as const;

    // All PAID orders in range — grouped by payment method for the cash register
    const paidBreakdownRows = await db
      .select({
        method:     orders.paymentMethod,
        orderCount: sql<number>`COUNT(${orders.id})`,
        total:      sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)`,
      })
      .from(orders)
      .where(and(activeCondition, eq(orders.paymentStatus, "paid")))
      .groupBy(orders.paymentMethod);

    const unpaidBreakdownRows = await db
      .select({
        method:     orders.paymentMethod,
        orderCount: sql<number>`COUNT(${orders.id})`,
        total:      sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)`,
      })
      .from(orders)
      .where(and(activeCondition, eq(orders.paymentStatus, "unpaid")))
      .groupBy(orders.paymentMethod);

    const unpaidMap = new Map(unpaidBreakdownRows.map(r => [String(r.method), { total: Number(r.total), count: Number(r.orderCount) }]));
    const paymentMethodTotals: PaymentMethodTotal[] = paidBreakdownRows.map(r => ({
      method:     String(r.method),
      paid:       Number(r.total),
      unpaid:     unpaidMap.get(String(r.method))?.total ?? 0,
      total:      Number(r.total) + (unpaidMap.get(String(r.method))?.total ?? 0),
      orderCount: Number(r.orderCount) + (unpaidMap.get(String(r.method))?.count ?? 0),
    }));
    // Add unpaid-only methods (methods with no paid orders)
    for (const [method, data] of unpaidMap) {
      if (!paidBreakdownRows.find(r => String(r.method) === method)) {
        paymentMethodTotals.push({ method, paid: 0, unpaid: data.total, total: data.total, orderCount: data.count });
      }
    }

    const totalCashPaid = paymentMethodTotals
      .filter(r => (CASH_METHODS as readonly string[]).includes(r.method))
      .reduce((s, r) => s + r.paid, 0);

    const totalDigitalPaid = paymentMethodTotals
      .filter(r => (DIGITAL_METHODS as readonly string[]).includes(r.method))
      .reduce((s, r) => s + r.paid, 0);

    const totalPaidSales = paymentMethodTotals.reduce((s, r) => s + r.paid, 0);

    // Cash collected by a rider but not yet handed in.
    const riderCashOrders = alias(users, "riderCashAlias");
    const riderCashRows = await db
      .select({
        riderId:      orders.riderId,
        riderName:    riderCashOrders.name,
        orderId:      orders.id,
        customerName: orders.customerName,
        totalAmount:  orders.totalAmount,
        paymentMethod: orders.paymentMethod,
      })
      .from(orders)
      .leftJoin(riderCashOrders, eq(orders.riderId, riderCashOrders.id))
      .where(and(
        activeCondition,
        isNotNull(orders.riderId),
        eq(orders.orderType, "delivery"),
        inArray(orders.paymentMethod, [...CASH_METHODS]),
        eq(orders.paymentStatus, "collected_by_rider")
      ))
      .orderBy(orders.riderId);

    // Group by rider
    const riderMap = new Map<string, RiderCashEntry>();
    for (const row of riderCashRows) {
      if (!row.riderId) continue;
      const existing = riderMap.get(row.riderId);
      const orderEntry = { id: row.orderId, customerName: row.customerName, totalAmount: row.totalAmount, paymentMethod: row.paymentMethod };
      if (existing) {
        existing.totalCash += row.totalAmount;
        existing.orderCount += 1;
        existing.orders.push(orderEntry);
      } else {
        riderMap.set(row.riderId, {
          riderId: row.riderId,
          riderName: row.riderName ?? "Unknown Rider",
          orderCount: 1,
          totalCash: row.totalAmount,
          orders: [orderEntry],
        });
      }
    }
    const riderCash = [...riderMap.values()];
    const cashWithRiders = riderCash.reduce((s, r) => s + r.totalCash, 0);

    // Cash with waiters (dine-in/pickup Cash orders that are unpaid — counter not reconciled)
    const waiterCashOrders = alias(users, "waiterCashAlias");
    const waiterCashRows = await db
      .select({
        waiterId:     orders.waiterId,
        waiterName:   waiterCashOrders.name,
        orderId:      orders.id,
        customerName: orders.customerName,
        totalAmount:  orders.totalAmount,
        orderType:    orders.orderType,
      })
      .from(orders)
      .leftJoin(waiterCashOrders, eq(orders.waiterId, waiterCashOrders.id))
      .where(and(
        activeCondition,
        isNotNull(orders.waiterId),
        inArray(orders.orderType, ["dine_in", "pickup"]),
        inArray(orders.paymentMethod, [...CASH_METHODS]),
        eq(orders.paymentStatus, "unpaid")
      ))
      .orderBy(orders.waiterId);

    const waiterMap = new Map<string, WaiterCashEntry>();
    for (const row of waiterCashRows) {
      if (!row.waiterId) continue;
      const existing = waiterMap.get(row.waiterId);
      const orderEntry = { id: row.orderId, customerName: row.customerName, totalAmount: row.totalAmount, orderType: row.orderType };
      if (existing) {
        existing.totalCash += row.totalAmount;
        existing.orderCount += 1;
        existing.orders.push(orderEntry);
      } else {
        waiterMap.set(row.waiterId, {
          waiterId: row.waiterId,
          waiterName: row.waiterName ?? "Unknown Waiter",
          orderCount: 1,
          totalCash: row.totalAmount,
          orders: [orderEntry],
        });
      }
    }
    const waiterCash = [...waiterMap.values()];
    const cashWithWaiters = waiterCash.reduce((s, w) => s + w.totalCash, 0);

    // Outstanding credit is unpaid non-cash orders, plus dine-in tabs.
    const [unpaidCreditRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)` })
      .from(orders)
      .where(and(
        activeCondition,
        eq(orders.paymentStatus, "unpaid"),
        or(notInArray(orders.paymentMethod, [...CASH_METHODS]), eq(orders.orderType, "dine_in"))
      ));
    const totalUnpaidCredit = Number(unpaidCreditRow?.total ?? 0);

    // ── Lost orders ────────────────────────────────────────────────────────────
    const lostOrders = await db
      .select({
        id:              orders.id,
        customerName:    orders.customerName,
        totalAmount:     orders.totalAmount,
        orderType:       orders.orderType,
        status:          orders.status,
        rejectionReason: orders.rejectionReason,
        delayReason:     orders.delayReason,
        createdAt:       orders.createdAt,
      })
      .from(orders)
      .where(and(rangeCondition, inArray(orders.status, [...LOST_STATUSES])))
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(5);

    return {
      success: true,
      data: {
        stats: {
          orderValue:        Number(statsRow.orderValue),
          grossSales:        Number(statsRow.grossSales),
          totalDiscounts:    Number(statsRow.totalDiscounts),
          totalDeliveryFees: Number(statsRow.totalDeliveryFees),
          netRevenue:        Number(statsRow.netRevenue),
          totalOrders:       Number(statsRow.totalOrders),
          avgOrderValue:     Math.round(Number(statsRow.avgOrderValue)),
          deliveryOrders:    Number(statsRow.deliveryOrders),
          pickupOrders:      Number(statsRow.pickupOrders),
          dineInOrders:      Number(statsRow.dineInOrders),
          deliveryRevenue:   Number(statsRow.deliveryRevenue),
          pickupRevenue:     Number(statsRow.pickupRevenue),
          dineInRevenue:     Number(statsRow.dineInRevenue),
          unpaidAmount:      Number(statsRow.unpaidAmount),
          paidAmount:        Number(statsRow.paidAmount),
          cashWithRiders:    Number(statsRow.cashWithRiders),
        },
        dailyRevenue: completeDailyRevenue,
        paymentBreakdown: paymentBreakdown.map(r => ({
          method:  String(r.method),
          count:   Number(r.count),
          collected: Number(r.collected),
        })),
        unpaidOrders:  unpaidOrders  as UnpaidOrder[],
        lostOrders:    lostOrders    as LostOrder[],
        lostRevenue:   Number(lostRow.total),
        registerClose: {
          totalCashPaid,
          totalDigitalPaid,
          cashWithRiders,
          cashWithWaiters,
          paymentMethodTotals,
          riderCash,
          waiterCash,
          totalPaidSales,
          totalUnpaidCredit,
        },
      },
    };
  } catch (error) {
    console.error("Finance summary error:", error);
    return { success: false, error: "Failed to load financial summary" };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Register State Management
// ─────────────────────────────────────────────────────────────────────────────

export async function getRegisterState(): Promise<{ success: true; data: typeof registerShifts.$inferSelect | null } | { success: false; error: string }> {
  const session = await requireManagerPermission("finance", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const [openShift] = await db
      .select()
      .from(registerShifts)
      .where(and(eq(registerShifts.status, "open"), eq(registerShifts.restaurantId, session.restaurantId)))
      .orderBy(desc(registerShifts.openedAt))
      .limit(1);
    
    return { success: true, data: openShift || null };
  } catch (error) {
    console.error("Get register state error:", error);
    return { success: false, error: "Failed to get register state" };
  }
}

export async function openRegister(startingFloat: number): Promise<{ success: true; data: typeof registerShifts.$inferSelect } | { success: false; error: string }> {
  const session = await requireManagerPermission("finance", "update");
  if (!session.id) return { success: false, error: "Unauthorized" };
  if (!Number.isSafeInteger(startingFloat) || startingFloat < 0 || startingFloat > 100_000_000) return { success: false, error: "Invalid starting float." };

  try {
    if (!session.restaurantId) return { success: false, error: "No restaurant context" };

    const newShift = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`register:${session.restaurantId}`}))`);
      const [existing] = await tx.select().from(registerShifts)
        .where(and(eq(registerShifts.restaurantId, session.restaurantId!), eq(registerShifts.status, "open")))
        .limit(1);
      if (existing) return null;
      const [created] = await tx.insert(registerShifts).values({
        restaurantId: session.restaurantId!, openedById: session.id, startingFloat, status: "open",
      }).returning();
      return created;
    });
    if (!newShift) return { success: false, error: "A register is already open." };

    revalidatePath("/admin/finance");
    revalidatePath("/admin/register");
    revalidatePath("/admin/dashboard");
    return { success: true, data: newShift };
  } catch (error) {
    console.error("Open register error:", error);
    return { success: false, error: "Failed to open register" };
  }
}

export async function closeRegister(shiftId: string, actualCash: number, notes?: string): Promise<{ success: true; data: typeof registerShifts.$inferSelect; alreadyClosed?: boolean } | { success: false; error: string }> {
  const session = await requireManagerPermission("finance", "update");
  if (!session?.id) return { success: false, error: "Unauthorized" };
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!Number.isSafeInteger(actualCash) || actualCash < 0 || actualCash > 100_000_000) return { success: false, error: "Invalid register amounts." };
  if (notes && notes.length > 2000) return { success: false, error: "Notes are too long." };

  try {
    const closedShift = await db.transaction(async (tx) => {
      // Exclude new orders before taking the shift snapshot. Manual order
      // creation uses the matching shared lock, so already-started orders
      // finish before this close and later orders see the closed shift.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`register:${session.restaurantId}`}))`);
      const [shift] = await tx.select().from(registerShifts).where(and(
        eq(registerShifts.id, shiftId), eq(registerShifts.restaurantId, session.restaurantId!),
      )).limit(1).for("update");
      if (!shift) return null;
      if (shift.status === "closed") return { kind: "already-closed" as const, shift };
      const closedAt = new Date();
      const [outstandingCash] = await tx.select({ amount: sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)` })
        .from(orders)
        .where(and(
          eq(orders.restaurantId, session.restaurantId!),
          inArray(orders.status, [...ACTIVE_STATUSES]),
          or(
            and(
              eq(orders.paymentStatus, "collected_by_rider"),
              eq(orders.orderType, "delivery"),
              inArray(orders.paymentMethod, ["Cash", "COD"]),
              isNotNull(orders.riderId),
            ),
            and(
              eq(orders.paymentStatus, "unpaid"),
              inArray(orders.orderType, ["dine_in", "pickup"]),
              inArray(orders.paymentMethod, ["Cash", "COD"]),
              isNotNull(orders.waiterId),
            ),
          ),
        ));
      if (Number(outstandingCash.amount) > 0) return { kind: "blocked" as const };

      const events = await tx.select({ type: financialEvents.type, direction: financialEvents.direction, amount: financialEvents.amount, paymentMethod: financialEvents.paymentMethod })
        .from(financialEvents).where(and(eq(financialEvents.restaurantId, session.restaurantId!), eq(financialEvents.shiftId, shift.id)));
      const expected = calculateExpectedCash(shift.startingFloat, events);
      const [updated] = await tx.update(registerShifts).set({
        status: "closed", closedById: session.id, closedAt, actualCash,
        expectedCash: expected, variance: calculateVariance(actualCash, expected), notes: notes || null,
      }).where(and(
        eq(registerShifts.id, shiftId), eq(registerShifts.restaurantId, session.restaurantId!), eq(registerShifts.status, "open"),
      )).returning();
      return updated ? { kind: "closed" as const, shift: updated } : null;
    });
    if (!closedShift) return { success: false, error: "Register shift not found." };
    if (closedShift.kind === "blocked") {
      return { success: false, error: "Reconcile cash held by riders and counter staff before closing this shift." };
    }

    if (closedShift.kind === "closed") {
      revalidatePath("/admin/finance");
      revalidatePath("/admin/register");
      revalidatePath("/admin/dashboard");
    }
    return { success: true, data: closedShift.shift, ...(closedShift.kind === "already-closed" ? { alreadyClosed: true } : {}) };
  } catch (error) {
    if (isMissingFinancialEventsTable(error)) {
      console.error("Finance integrity migration is pending; register close was not attempted.");
      return { success: false, error: "Finance setup is incomplete. Apply the pending database migrations before using register reconciliation." };
    }
    console.error("Close register error:", error);
    return { success: false, error: "Failed to close register" };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Standalone lean action for the Daily Register page.
// Only runs the 5 queries needed for cash reconciliation — no charts, no stats.
// ─────────────────────────────────────────────────────────────────────────────
export async function getRegisterCloseData(shiftId: string): Promise<{ success: true; data: RegisterCloseData } | { success: false; error: string }> {
  const session = await requireManagerPermission("finance", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");

  try {
    const [shift] = await db.select().from(registerShifts).where(and(eq(registerShifts.id, shiftId), eq(registerShifts.restaurantId, session.restaurantId)));
    if (!shift) {
      return { success: false, error: "Shift not found" };
    }

    // Outstanding cash remains a live operational balance while this is the
    // restaurant's sole open shift; settled money is read from immutable events.
    const unpaidCondition = and(
      eq(orders.restaurantId, session.restaurantId),
      inArray(orders.status, [...ACTIVE_STATUSES]),
    );

    const CASH_METHODS    = ["Cash", "COD"]                          as const;
    const DIGITAL_METHODS = ["JazzCash", "EasyPaisa", "Card", "Bank"] as const;

    // ── Run all queries in parallel ──────────────────────────────────────────
    const riderCashAlias    = alias(users, "riderCashAlias2");
    const waiterCashAlias   = alias(users, "waiterCashAlias2");

    const [
      paidBreakdownRows,
      riderCashRows,
      waiterCashRows,
      unpaidTotals,
      restaurantRows,
    ] = await Promise.all([
      // 1. Payments explicitly received in this shift (not mutable order timestamps)
      db.select({
        method: financialEvents.paymentMethod,
        orderCount: sql<number>`COUNT(*)`,
        total: sql<number>`COALESCE(SUM(${financialEvents.amount}), 0)`,
      }).from(financialEvents).where(and(
        eq(financialEvents.restaurantId, session.restaurantId), eq(financialEvents.shiftId, shift.id),
        eq(financialEvents.type, "payment"), eq(financialEvents.direction, "in"),
      )).groupBy(financialEvents.paymentMethod),

      // 2. Cash collected by riders, awaiting handover to the restaurant.
      db.select({
        riderId:       orders.riderId,
        riderName:     riderCashAlias.name,
        orderId:       orders.id,
        customerName:  orders.customerName,
        totalAmount:   orders.totalAmount,
        paymentMethod: orders.paymentMethod,
      })
        .from(orders)
        .leftJoin(riderCashAlias, and(eq(orders.riderId, riderCashAlias.id), eq(riderCashAlias.restaurantId, session.restaurantId)))
        .where(and(
          unpaidCondition,
          isNotNull(orders.riderId),
          eq(orders.orderType, "delivery"),
          inArray(orders.paymentMethod, [...CASH_METHODS]),
          eq(orders.paymentStatus, "collected_by_rider")
        ))
        .orderBy(orders.riderId),

      // 3. Cash with waiters (dine-in/pickup cash not yet reconciled)
      db.select({
        waiterId:     orders.waiterId,
        waiterName:   waiterCashAlias.name,
        orderId:      orders.id,
        customerName: orders.customerName,
        totalAmount:  orders.totalAmount,
        orderType:    orders.orderType,
      })
        .from(orders)
        .leftJoin(waiterCashAlias, and(eq(orders.waiterId, waiterCashAlias.id), eq(waiterCashAlias.restaurantId, session.restaurantId)))
        .where(and(
          unpaidCondition,
          isNotNull(orders.waiterId),
          inArray(orders.orderType, ["dine_in", "pickup"]),
          inArray(orders.paymentMethod, [...CASH_METHODS]),
          eq(orders.paymentStatus, "unpaid")
        ))
        .orderBy(orders.waiterId),

      // 4. Total Unpaid Credits (any order that is unpaid)
      db.select({
        total: sql<number>`COALESCE(SUM(${orders.totalAmount}), 0)`,
      })
      .from(orders)
      .where(and(
        unpaidCondition,
        eq(orders.paymentStatus, "unpaid"),
        or(
          inArray(orders.paymentMethod, [...DIGITAL_METHODS]),
          and(inArray(orders.paymentMethod, [...CASH_METHODS]), isNull(orders.waiterId)),
        ),
      )),
      db.select({ name: restaurants.name }).from(restaurants)
        .where(eq(restaurants.id, session.restaurantId)).limit(1),
    ]);

    // ── Build payment method totals (PAID ONLY) ─────────────────────────────
    const paymentMethodTotals: PaymentMethodTotal[] = paidBreakdownRows.map(r => ({
      method:     String(r.method),
      paid:       Number(r.total),
      unpaid:     0,
      total:      Number(r.total),
      orderCount: Number(r.orderCount),
    }));

    const totalCashPaid = paymentMethodTotals
      .filter(r => (CASH_METHODS as readonly string[]).includes(r.method))
      .reduce((s, r) => s + r.paid, 0);

    const totalDigitalPaid = paymentMethodTotals
      .filter(r => (DIGITAL_METHODS as readonly string[]).includes(r.method))
      .reduce((s, r) => s + r.paid, 0);

    const totalPaidSales = paymentMethodTotals.reduce((s, r) => s + r.paid, 0);

    // ── Group rider cash ────────────────────────────────────────────────────
    const riderMap = new Map<string, RiderCashEntry>();
    for (const row of riderCashRows) {
      if (!row.riderId) continue;
      const entry = { id: row.orderId, customerName: row.customerName, totalAmount: row.totalAmount, paymentMethod: row.paymentMethod };
      const existing = riderMap.get(row.riderId);
      if (existing) {
        existing.totalCash += row.totalAmount;
        existing.orderCount += 1;
        existing.orders.push(entry);
      } else {
        riderMap.set(row.riderId, { riderId: row.riderId, riderName: row.riderName ?? "Unknown Rider", orderCount: 1, totalCash: row.totalAmount, orders: [entry] });
      }
    }
    const riderCash = [...riderMap.values()];
    const cashWithRiders = riderCash.reduce((s, r) => s + r.totalCash, 0);

    // ── Group waiter cash ───────────────────────────────────────────────────
    const waiterMap = new Map<string, WaiterCashEntry>();
    for (const row of waiterCashRows) {
      if (!row.waiterId) continue;
      const entry = { id: row.orderId, customerName: row.customerName, totalAmount: row.totalAmount, orderType: row.orderType };
      const existing = waiterMap.get(row.waiterId);
      if (existing) {
        existing.totalCash += row.totalAmount;
        existing.orderCount += 1;
        existing.orders.push(entry);
      } else {
        waiterMap.set(row.waiterId, { waiterId: row.waiterId, waiterName: row.waiterName ?? "Unknown Waiter", orderCount: 1, totalCash: row.totalAmount, orders: [entry] });
      }
    }
    const waiterCash = [...waiterMap.values()];
    const cashWithWaiters = waiterCash.reduce((s, w) => s + w.totalCash, 0);

    return {
      success: true,
      data: {
        shift: {
          id: shift.id,
          openedAt: shift.openedAt,
          closedAt: shift.closedAt,
          startingFloat: shift.startingFloat,
          status: shift.status,
        },
        restaurantName: restaurantRows[0]?.name ?? session.restaurantName,
        totalCashPaid,
        totalDigitalPaid,
        cashWithRiders,
        cashWithWaiters,
        paymentMethodTotals,
        riderCash,
        waiterCash,
        totalPaidSales,
        totalUnpaidCredit: Number(unpaidTotals[0]?.total || 0),
      },
    };
  } catch (error) {
    if (isMissingFinancialEventsTable(error)) {
      console.error("Finance integrity migration is pending; register data is unavailable.");
      return { success: false, error: "Finance setup is incomplete. Apply the pending database migrations before using register reconciliation." };
    }
    console.error("Register close error:", error);
    return { success: false, error: "Failed to load register data" };
  }
}

export async function markOrderPaid(orderId: string): Promise<{ success: boolean; error?: string }> {
  const session = await requireManagerPermission("finance", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${`register:${session.restaurantId}`}))`);
      const [activeShift] = await tx.select({ id: registerShifts.id }).from(registerShifts).where(and(
        eq(registerShifts.status, "open"), eq(registerShifts.restaurantId, session.restaurantId!),
      )).limit(1).for("update");
      if (!activeShift) return { success: false, error: "Cannot reconcile cash because no register shift is open." };

      const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId!))).limit(1).for("update");
      if (order?.paymentStatus === "paid") return { success: true };
      if (!order || order.paymentStatus !== "unpaid" || !ACTIVE_STATUSES.includes(order.status as typeof ACTIVE_STATUSES[number])) {
        return { success: false, error: "This order is no longer awaiting payment." };
      }
      if (order.totalAmount > 0) await tx.insert(financialEvents).values({
        restaurantId: session.restaurantId!, orderId: order.id, shiftId: activeShift.id,
        type: "payment", direction: "in", amount: order.totalAmount, paymentMethod: order.paymentMethod,
        idempotencyKey: `order-payment:${order.id}`, recordedBy: session.id,
      }).onConflictDoNothing();
      const [updatedOrder] = await tx.update(orders)
        .set({ paymentStatus: "paid", updatedAt: new Date() })
        .where(and(
          eq(orders.id, orderId),
          eq(orders.restaurantId, session.restaurantId!),
          inArray(orders.status, [...ACTIVE_STATUSES]),
          eq(orders.paymentStatus, "unpaid"),
        ))
        .returning({ id: orders.id });
      return updatedOrder
        ? { success: true }
        : { success: false, error: "This order is no longer awaiting cash reconciliation." };
    });
    if (result.success) {
      revalidatePath("/admin/finance");
      revalidatePath("/admin/orders");
      revalidatePath("/admin/orders/history");
    }
    return result;
  } catch (error) {
    console.error("Mark paid error:", error);
    return { success: false, error: "Failed to mark order as paid" };
  }
}

const refundRequestSchema = z.object({
  orderId: z.string().min(1).max(12),
  requestId: z.string().uuid(),
  reason: z.string().trim().min(1).max(255),
});

/** Records a full restaurant-processed refund. No payment provider is called. */
export async function refundPaidOrder(orderId: string, requestId: string, reason: string) {
  const session = await requireManagerPermission("finance", "update");
  if (!session.restaurantId) return { success: false as const, error: "No restaurant context." };
  const parsed = refundRequestSchema.safeParse({ orderId, requestId, reason });
  if (!parsed.success) return { success: false as const, error: "Enter a valid refund reason and retry." };

  const idempotencyKey = `restaurant-refund:${parsed.data.orderId}:${parsed.data.requestId}`;
  try {
    const result = await db.transaction(async (tx) => {
      // Match register-close's exclusive lock and payment's shared lock so a cash
      // refund is included in exactly one open shift's drawer reconciliation.
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${`register:${session.restaurantId}`}))`);

      const [order] = await tx.select().from(orders).where(and(
        eq(orders.id, parsed.data.orderId), eq(orders.restaurantId, session.restaurantId!),
      )).limit(1).for("update");
      if (!order) return { success: false as const, error: "Order not found." };

      const [priorRequest] = await tx.select({
        orderId: financialEvents.orderId,
        type: financialEvents.type,
        direction: financialEvents.direction,
      }).from(financialEvents).where(and(
        eq(financialEvents.restaurantId, session.restaurantId!),
        eq(financialEvents.idempotencyKey, idempotencyKey),
      )).limit(1);
      if (priorRequest) {
        if (priorRequest.orderId === order.id && priorRequest.type === "refund" && priorRequest.direction === "out") {
          return { success: true as const, duplicate: true };
        }
        return { success: false as const, error: "This refund request key was already used." };
      }

      const paymentLedger = await tx.select({
        type: financialEvents.type,
        direction: financialEvents.direction,
        amount: financialEvents.amount,
        paymentMethod: financialEvents.paymentMethod,
      }).from(financialEvents).where(and(
        eq(financialEvents.restaurantId, session.restaurantId!),
        eq(financialEvents.orderId, order.id),
      ));
      const paymentRows = paymentLedger.filter((event) => event.type === "payment" && event.direction === "in");
      const refundRows = paymentLedger.filter((event) => event.type === "refund" && event.direction === "out");
      const paidAmount = paymentRows.reduce((total, event) => total + event.amount, 0);
      const refundedAmount = refundRows.reduce((total, event) => total + event.amount, 0);
      if (paymentRows.length > 1) {
        return { success: false as const, error: "This order has multiple payment records and needs finance review before refunding." };
      }
      const paymentMethod = paymentRows[0]?.paymentMethod;
      const decision = evaluateFullRefund(order.paymentStatus, paidAmount, refundedAmount);
      if (!decision.allowed) return { success: false as const, error: decision.error };
      if (!paymentMethod) return { success: false as const, error: "A verified payment method is required before refunding this order." };

      const [activeShift] = await tx.select({ id: registerShifts.id }).from(registerShifts).where(and(
        eq(registerShifts.restaurantId, session.restaurantId!), eq(registerShifts.status, "open"),
      )).limit(1);
      const isCash = paymentMethod === "Cash" || paymentMethod === "COD";
      if (isCash && !activeShift) {
        return { success: false as const, error: "Open a register shift before recording a cash refund." };
      }

      const [refundEvent] = await tx.insert(financialEvents).values({
        restaurantId: session.restaurantId!,
        orderId: order.id,
        shiftId: activeShift?.id ?? null,
        type: "refund",
        direction: "out",
        amount: decision.refundableAmount,
        paymentMethod,
        idempotencyKey,
        reference: `Refund for ${order.id}`,
        reason: parsed.data.reason,
        recordedBy: session.id,
      }).onConflictDoNothing().returning({ id: financialEvents.id });
      if (!refundEvent) {
        return { success: false as const, error: "This refund request was already processed. Refresh the order before retrying." };
      }

      const [updatedOrder] = await tx.update(orders).set({
        paymentStatus: "refunded",
        updatedAt: new Date(),
        orderVersion: sql<number>`${orders.orderVersion} + 1`,
      }).where(and(
        eq(orders.id, order.id), eq(orders.restaurantId, session.restaurantId!),
        eq(orders.paymentStatus, "paid"), eq(orders.orderVersion, order.orderVersion),
      )).returning({ id: orders.id });
      if (!updatedOrder) throw new Error("This order changed while the refund was being recorded. Refresh and retry.");

      await tx.insert(activityLog).values({
        restaurantId: session.restaurantId!,
        userId: session.id,
        action: "Order Refunded",
        targetType: "order",
        targetId: order.id,
        metadata: {
          amount: decision.refundableAmount,
          paymentMethod,
          reason: parsed.data.reason,
          idempotencyKey,
          financialEventId: refundEvent.id,
        },
      });
      return { success: true as const, duplicate: false };
    });

    if (!result.success) return result;
    if (!result.duplicate) {
      revalidatePath("/admin/finance");
      revalidatePath("/admin/register");
      revalidatePath("/admin/orders");
      revalidatePath("/admin/orders/history");
      revalidatePath(`/admin/orders/details/${parsed.data.orderId}`);
    }
    return result;
  } catch (error) {
    console.error("Refund order error:", error);
    return { success: false as const, error: "Could not record the refund. Refresh the order and try again." };
  }
}
