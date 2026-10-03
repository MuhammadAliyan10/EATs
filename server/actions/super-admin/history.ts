"use server";

import { and, count, desc, eq, gte, ilike, lt, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { cities, financialEvents, orders, registerShifts, restaurants, tenantBillingLedger, users } from "@/database/schema";
import { getSession } from "@/lib/auth/session";

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized");
}

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Choose a valid calendar date.");

function validateDateRange(value: { from?: string; to?: string }, context: z.RefinementCtx) {
  if (!value.from || !value.to) return;
  if (value.from > value.to) {
    context.addIssue({ code: "custom", path: ["to"], message: "End date must be on or after the start date." });
    return;
  }
  const days = (Date.parse(`${value.to}T00:00:00.000Z`) - Date.parse(`${value.from}T00:00:00.000Z`)) / 86_400_000;
  if (days > 400) context.addIssue({ code: "custom", path: ["to"], message: "Choose a date range of 400 days or less." });
}

const inputSchema = z.object({
  page: z.number().int().min(1).max(100_000).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).default(""),
  city: z.string().trim().max(100).default(""),
  restaurant: z.string().trim().max(100).default(""),
  type: z.enum(["all", "payment", "refund", "adjustment"]).default("all"),
  paymentMethod: z.enum(["all", "COD", "Cash", "Card", "JazzCash", "EasyPaisa", "Bank"]).default("all"),
  from: dateKeySchema.optional(),
  to: dateKeySchema.optional(),
}).superRefine(validateDateRange);

export async function getTransactionHistory(input: z.input<typeof inputSchema> = {}) {
  await requireSuperAdmin();
  const parsed = inputSchema.parse(input);
  const conditions = [];
  if (parsed.city) conditions.push(eq(restaurants.citySlug, parsed.city));
  if (parsed.restaurant) conditions.push(ilike(restaurants.name, `%${parsed.restaurant.replace(/[\\%_]/g, "\\$&")}%`));
  if (parsed.type !== "all") conditions.push(eq(financialEvents.type, parsed.type));
  if (parsed.paymentMethod !== "all") conditions.push(eq(financialEvents.paymentMethod, parsed.paymentMethod));
  if (parsed.from) conditions.push(gte(financialEvents.recordedAt, new Date(`${parsed.from}T00:00:00+05:00`)));
  if (parsed.to) conditions.push(lt(financialEvents.recordedAt, new Date(new Date(`${parsed.to}T00:00:00+05:00`).getTime() + 86_400_000)));
  if (parsed.search) {
    const search = `%${parsed.search.replace(/[\\%_]/g, "\\$&")}%`;
    const byId = z.string().uuid().safeParse(parsed.search);
    conditions.push(or(
      ilike(restaurants.name, search),
      ilike(financialEvents.reference, search),
      ilike(financialEvents.reason, search),
      ilike(financialEvents.orderId, search),
      byId.success ? eq(financialEvents.id, byId.data) : undefined,
    )!);
  }
  const where = and(...conditions);
  const [totalRows, rows, cityOptions] = await Promise.all([
    db.select({ total: count() }).from(financialEvents).innerJoin(restaurants, eq(restaurants.id, financialEvents.restaurantId)).where(where),
    db.select({
      id: financialEvents.id, restaurantId: financialEvents.restaurantId, restaurantName: restaurants.name, restaurantSlug: restaurants.slug,
      city: cities.name, citySlug: restaurants.citySlug, orderId: financialEvents.orderId, shiftId: financialEvents.shiftId,
      type: financialEvents.type, direction: financialEvents.direction, amount: financialEvents.amount,
      paymentMethod: financialEvents.paymentMethod, reference: financialEvents.reference, reason: financialEvents.reason,
      recordedAt: financialEvents.recordedAt, actorName: users.name, actorPhone: users.phone,
      shiftOpenedAt: registerShifts.openedAt, shiftClosedAt: registerShifts.closedAt,
    }).from(financialEvents).innerJoin(restaurants, eq(restaurants.id, financialEvents.restaurantId))
      .innerJoin(cities, eq(cities.slug, restaurants.citySlug)).leftJoin(users, eq(users.id, financialEvents.recordedBy))
      .leftJoin(orders, eq(orders.id, financialEvents.orderId)).leftJoin(registerShifts, eq(registerShifts.id, financialEvents.shiftId))
      .where(where).orderBy(desc(financialEvents.recordedAt), desc(financialEvents.id))
      .limit(parsed.pageSize).offset((parsed.page - 1) * parsed.pageSize),
    db.select({ name: cities.name, slug: cities.slug }).from(cities).orderBy(cities.name),
  ]);
  const total = totalRows[0]?.total ?? 0;
  return { rows, total, page: parsed.page, pageSize: parsed.pageSize, pageCount: Math.max(1, Math.ceil(total / parsed.pageSize)), cities: cityOptions };
}

/** Historical tenant-balance ledger, kept separate from register cash events because its signs are balance movements. */
export async function getPlatformFeeHistory(input: { page?: number; pageSize?: number; search?: string; city?: string; from?: string; to?: string } = {}) {
  await requireSuperAdmin();
  const parsed = z.object({ page: z.number().int().min(1).max(100_000).default(1), pageSize: z.number().int().min(1).max(100).default(25), search: z.string().trim().max(100).default(""), city: z.string().trim().max(100).default(""), from: dateKeySchema.optional(), to: dateKeySchema.optional() }).superRefine(validateDateRange).parse(input);
  const conditions = [];
  if (parsed.city) conditions.push(eq(restaurants.citySlug, parsed.city));
  if (parsed.search) {
    const term = `%${parsed.search.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(or(ilike(restaurants.name, term), ilike(tenantBillingLedger.description, term), ilike(tenantBillingLedger.orderId, term))!);
  }
  if (parsed.from) conditions.push(gte(tenantBillingLedger.createdAt, new Date(`${parsed.from}T00:00:00+05:00`)));
  if (parsed.to) conditions.push(lt(tenantBillingLedger.createdAt, new Date(new Date(`${parsed.to}T00:00:00+05:00`).getTime() + 86_400_000)));
  const where = and(...conditions);
  const [countRows, rows] = await Promise.all([
    db.select({ total: count() }).from(tenantBillingLedger).innerJoin(restaurants, eq(restaurants.id, tenantBillingLedger.restaurantId)).where(where),
    db.select({ id: tenantBillingLedger.id, restaurantId: tenantBillingLedger.restaurantId, restaurantName: restaurants.name, city: cities.name, orderId: tenantBillingLedger.orderId, entryType: tenantBillingLedger.entryType, amount: tenantBillingLedger.amount, balanceAfter: tenantBillingLedger.balanceAfter, description: tenantBillingLedger.description, createdAt: tenantBillingLedger.createdAt })
      .from(tenantBillingLedger).innerJoin(restaurants, eq(restaurants.id, tenantBillingLedger.restaurantId)).innerJoin(cities, eq(cities.slug, restaurants.citySlug))
      .where(where).orderBy(desc(tenantBillingLedger.createdAt), desc(tenantBillingLedger.id)).limit(parsed.pageSize).offset((parsed.page - 1) * parsed.pageSize),
  ]);
  const total = countRows[0]?.total ?? 0;
  return { rows, total, page: parsed.page, pageSize: parsed.pageSize, pageCount: Math.max(1, Math.ceil(total / parsed.pageSize)) };
}
