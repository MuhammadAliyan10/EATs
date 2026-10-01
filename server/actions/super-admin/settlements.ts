"use server";

import { and, asc, count, eq, ilike, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import { activityLog, cities, restaurants, tenantBillingLedger } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { safeFinanceInteger } from "@/lib/super-admin/finance";

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized");
  return session;
}

const pageInput = z.object({ page: z.number().int().min(1).max(100_000).default(1), pageSize: z.number().int().min(1).max(50).default(25), search: z.string().trim().max(100).default(""), city: z.string().trim().max(100).default("") });

export async function getTenantBalances(input: { page?: number; pageSize?: number; search?: string; city?: string } = {}) {
  await requireSuperAdmin();
  const parsed = pageInput.parse(input);
  const where = and(
    parsed.search ? ilike(restaurants.name, `%${parsed.search.replace(/[\\%_]/g, "\\$&")}%`) : undefined,
    parsed.city ? eq(restaurants.citySlug, parsed.city) : undefined,
  );
  const [countRows, data, cityOptions, summaryRows] = await Promise.all([
    db.select({ total: count() }).from(restaurants).where(where),
    db.select({
      id: restaurants.id, name: restaurants.name, slug: restaurants.slug, cityName: cities.name, citySlug: restaurants.citySlug,
      currentBalance: restaurants.currentBalance,
      ledgerBalance: sql<string>`coalesce(sum(${tenantBillingLedger.amount}), 0)::text`, isActive: restaurants.isActive,
      collectionCount: sql<string>`count(${tenantBillingLedger.id}) filter (where ${tenantBillingLedger.entryType} = 'settlement')::text`,
      lastCollectionAt: sql<Date | null>`max(${tenantBillingLedger.createdAt}) filter (where ${tenantBillingLedger.entryType} = 'settlement')`,
    }).from(restaurants).innerJoin(cities, eq(cities.slug, restaurants.citySlug))
      .leftJoin(tenantBillingLedger, eq(tenantBillingLedger.restaurantId, restaurants.id)).where(where)
      .groupBy(restaurants.id, cities.name).orderBy(asc(restaurants.name)).limit(parsed.pageSize).offset((parsed.page - 1) * parsed.pageSize),
    db.select({ name: cities.name, slug: cities.slug }).from(cities).orderBy(asc(cities.name)),
    db.select({
      outstandingRestaurants: sql<string>`count(*) filter (where coalesce((select sum(l.amount)::bigint from tenant_billing_ledger l where l.restaurant_id = ${restaurants.id}), 0) < 0)::text`,
      outstandingAmount: sql<string>`coalesce(sum(abs(coalesce((select sum(l.amount)::bigint from tenant_billing_ledger l where l.restaurant_id = ${restaurants.id}), 0)::numeric)) filter (where coalesce((select sum(l.amount)::bigint from tenant_billing_ledger l where l.restaurant_id = ${restaurants.id}), 0) < 0), 0)::text`,
      mismatchedRestaurants: sql<string>`count(*) filter (where coalesce((select sum(l.amount)::bigint from tenant_billing_ledger l where l.restaurant_id = ${restaurants.id}), 0) <> ${restaurants.currentBalance})::text`,
    }).from(restaurants),
  ]);
  const total = countRows[0]?.total ?? 0;
  return {
    rows: data.map((row) => { const ledgerBalance = safeFinanceInteger(row.ledgerBalance); return { ...row, currentBalance: safeFinanceInteger(row.currentBalance), ledgerBalance, reconciles: ledgerBalance === row.currentBalance, collectionCount: safeFinanceInteger(row.collectionCount) }; }),
    total,
    page: parsed.page,
    pageSize: parsed.pageSize,
    pageCount: Math.max(1, Math.ceil(total / parsed.pageSize)),
    cities: cityOptions,
    summary: { restaurantsOwing: safeFinanceInteger(summaryRows[0]?.outstandingRestaurants), outstandingAmount: safeFinanceInteger(summaryRows[0]?.outstandingAmount), mismatchedRestaurants: safeFinanceInteger(summaryRows[0]?.mismatchedRestaurants) },
  };
}

/** Records a reported platform-fee collection against a tenant balance. This is not a restaurant payout. */
export async function recordTenantFeeCollection(input: { restaurantId: string; amount: number; notes: string; idempotencyKey: string }) {
  const actor = await requireSuperAdmin();
  const parsed = z.object({
    restaurantId: z.string().uuid(), amount: z.number().int().positive().max(100_000_000),
    notes: z.string().trim().max(255).default(""), idempotencyKey: z.string().uuid(),
  }).parse(input);
  const marker = `[collection:${parsed.idempotencyKey}]`;
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`tenant-fee-collection:${parsed.restaurantId}`}))`);
    const [existing] = await tx.select({ balanceAfter: tenantBillingLedger.balanceAfter })
      .from(tenantBillingLedger).where(and(eq(tenantBillingLedger.restaurantId, parsed.restaurantId), eq(tenantBillingLedger.entryType, "settlement"), sql`${tenantBillingLedger.description} like ${`%${marker}%`}`)).limit(1);
    if (existing) return { balanceAfter: existing.balanceAfter, replayed: true };
    const [restaurant] = await tx.select({ currentBalance: restaurants.currentBalance, name: restaurants.name })
      .from(restaurants).where(eq(restaurants.id, parsed.restaurantId)).limit(1);
    if (!restaurant) throw new Error("Restaurant not found.");
    const [ledgerRow] = await tx.select({ balance: sql<string>`coalesce(sum(${tenantBillingLedger.amount}), 0)::text` }).from(tenantBillingLedger).where(eq(tenantBillingLedger.restaurantId, parsed.restaurantId));
    const ledgerBalance = safeFinanceInteger(ledgerRow?.balance);
    if (ledgerBalance !== restaurant.currentBalance) throw new Error("The tenant balance snapshot does not reconcile to its immutable ledger. Resolve the discrepancy before recording a collection.");
    if (ledgerBalance >= 0) throw new Error("There is no outstanding platform fee balance to collect.");
    const outstanding = -ledgerBalance;
    if (parsed.amount > outstanding) throw new Error("Collection cannot exceed the current outstanding platform fee balance.");
    const balanceAfter = ledgerBalance + parsed.amount;
    if (!Number.isSafeInteger(balanceAfter) || balanceAfter > 2_147_483_647 || balanceAfter < -2_147_483_648) throw new Error("Balance exceeds the supported integer range.");
    await tx.insert(tenantBillingLedger).values({
      restaurantId: parsed.restaurantId, entryType: "settlement", amount: parsed.amount, balanceAfter,
      description: `${marker} Platform fee collection${parsed.notes ? ` — ${parsed.notes}` : ""}`,
    });
    await tx.update(restaurants).set({ currentBalance: balanceAfter }).where(eq(restaurants.id, parsed.restaurantId));
    await tx.insert(activityLog).values({
      userId: null, action: "platform.tenant.fee_collection_recorded", targetType: "restaurant", targetId: parsed.restaurantId,
      metadata: { actorPlatformAdminId: actor.id, amount: parsed.amount, note: parsed.notes, idempotencyKey: parsed.idempotencyKey },
    });
    return { balanceAfter, replayed: false };
  });
  revalidatePath("/super-admin/finance/settlements");
  revalidatePath("/super-admin/finance/history");
  return { success: true, ...outcome };
}
