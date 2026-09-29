"use server";

import { db } from "@/database/db";
import { customerPhoneBlocks, orders } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { normalizePakistaniPhone, normalizedPakistaniPhoneSql } from "@/lib/phone";
import { and, count, desc, eq, gte, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeActivityLog } from "@/server/services/activity";

const customerSearchSchema = z.object({
  page: z.number().int().min(1).max(100_000).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).default(""),
});

export async function getCustomers(input: { page?: number; pageSize?: number; search?: string } = {}) {
  const session = await requireManagerPermission("staff", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = customerSearchSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid customer filters." };

  try {
    const normalizedPhone = normalizedPakistaniPhoneSql(orders.customerPhone);
    const customers = db.select({
      phone: sql<string>`max(${orders.customerPhone})`.as("phone"),
      phoneKey: normalizedPhone.as("phone_key"),
      name: sql<string>`max(${orders.customerName})`.as("name"),
      totalOrders: count().as("total_orders"),
      deliveredOrders: sql<number>`count(*) filter (where ${orders.status} = 'delivered')::int`.as("delivered_orders"),
      cancelledOrders: sql<number>`count(*) filter (where ${orders.status} in ('cancelled', 'rejected'))::int`.as("cancelled_orders"),
      lifetimeSpend: sql<number>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} = 'delivered'), 0)::int`.as("lifetime_spend"),
      lastOrderAt: sql<Date>`max(${orders.createdAt})`.as("last_order_at"),
    }).from(orders)
      .where(and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.orderType, "delivery"),
        isNotNull(orders.customerPhone),
        gte(sql`length(${normalizedPhone})`, 7),
      ))
      .groupBy(normalizedPhone)
      .as("delivery_customers");

    const where = parsed.data.search
      ? or(ilike(customers.name, `%${parsed.data.search}%`), ilike(customers.phone, `%${parsed.data.search}%`))
      : undefined;
    const [countRow] = await db.select({ total: count() }).from(customers).where(where);
    const total = Number(countRow.total);
    const pageCount = Math.ceil(total / parsed.data.pageSize);
    const page = Math.min(parsed.data.page, Math.max(1, pageCount));
    const data = await db.select({
      phone: customers.phone,
      phoneKey: customers.phoneKey,
      name: customers.name,
      totalOrders: customers.totalOrders,
      deliveredOrders: customers.deliveredOrders,
      cancelledOrders: customers.cancelledOrders,
      lifetimeSpend: customers.lifetimeSpend,
      lastOrderAt: customers.lastOrderAt,
    }).from(customers)
      .where(where)
      .orderBy(desc(customers.lastOrderAt))
      .limit(parsed.data.pageSize)
      .offset((page - 1) * parsed.data.pageSize);

    const blockRows = data.length
      ? await db.select({ phone: customerPhoneBlocks.phone, reason: customerPhoneBlocks.reason })
        .from(customerPhoneBlocks)
        .where(and(
          eq(customerPhoneBlocks.restaurantId, session.restaurantId),
          inArray(customerPhoneBlocks.phone, data.map((customer) => customer.phoneKey)),
        ))
      : [];
    const blocksByPhone = new Map(blockRows.map((block) => [block.phone, block.reason]));
    const customersData = data.map(({ phoneKey, ...customer }) => ({
      ...customer,
      isBlocked: blocksByPhone.has(phoneKey),
      blockReason: blocksByPhone.get(phoneKey) ?? null,
    }));

    return { success: true as const, data: customersData, total, page, pageSize: parsed.data.pageSize, pageCount };
  } catch (error) {
    console.error("Error fetching delivery customers:", error);
    return { success: false as const, error: "Failed to load delivery customers." };
  }
}

export async function setCustomerPhoneBlocked(input: { phone: string; customerName: string; blocked: boolean; reason?: string }) {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = z.object({
    phone: z.string().trim().min(7).max(20),
    customerName: z.string().trim().max(120).default("Customer"),
    blocked: z.boolean(),
    reason: z.string().trim().max(300).optional(),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid customer details." };
  const phone = normalizePakistaniPhone(parsed.data.phone);
  if (!/^\d{7,15}$/.test(phone)) return { success: false as const, error: "Enter a valid phone number." };

  try {
    const customerExists = await db.select({ phone: orders.customerPhone }).from(orders)
      .where(and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.orderType, "delivery"),
        isNotNull(orders.customerPhone),
        eq(normalizedPakistaniPhoneSql(orders.customerPhone), phone),
      )).limit(1);
    if (!customerExists.length) return { success: false as const, error: "Delivery customer not found." };

    if (parsed.data.blocked) {
      await db.insert(customerPhoneBlocks).values({
        restaurantId: session.restaurantId,
        phone,
        customerName: parsed.data.customerName || null,
        reason: parsed.data.reason || null,
        blockedBy: session.id,
      }).onConflictDoUpdate({
        target: [customerPhoneBlocks.restaurantId, customerPhoneBlocks.phone],
        set: { customerName: parsed.data.customerName || null, reason: parsed.data.reason || null, blockedBy: session.id },
      });
    } else {
      await db.delete(customerPhoneBlocks).where(and(
        eq(customerPhoneBlocks.restaurantId, session.restaurantId),
        eq(customerPhoneBlocks.phone, phone),
      ));
    }
    try {
      await writeActivityLog(parsed.data.blocked ? "customer.phone_blocked" : "customer.phone_unblocked", "customer", phone, {
        customerName: parsed.data.customerName,
        reason: parsed.data.reason ?? null,
      });
    } catch (auditError) {
      console.error("Could not write customer phone access audit log:", auditError);
    }
    revalidatePath("/admin/customers");
    return { success: true as const };
  } catch (error) {
    console.error("Failed to update customer phone block:", error);
    return { success: false as const, error: "Could not update customer order access." };
  }
}
