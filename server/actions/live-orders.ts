"use server";

import crypto from "crypto";
import { db } from "@/database/db";
import { orders, orderItems, users, menuItems, itemVariants, itemAddOns, restaurantTables, restaurantTableSessions, deals, dealSlots, orderStatusHistory, orderStatusEnum, orderItemStatusEnum, registerShifts, riderProfiles, customerPhoneBlocks, financialEvents } from "@/database/schema";
import { inArray, notInArray, eq, asc, desc, and, sql, or, gt, isNull, isNotNull, count, type SQL } from "drizzle-orm";
import { unstable_noStore as noStore } from "next/cache";
import { requireAdmin, requireKitchen, requireManagerPermission } from "@/lib/auth/session";
import { writeActivityLog } from "@/server/services/activity";
import { z } from "zod";
import { canKitchenTransition, canTransitionForFulfillment, type OrderFulfillment, type OrderStatus } from "@/lib/orders/fsm";
import { normalizePakistaniPhone } from "@/lib/phone";
import { isValidPakistaniMobile } from "@/lib/phone-validation";
import { hasPermission } from "@/lib/auth/rbac";

export type { OrderStatus } from "@/lib/orders/fsm";

export type OrderItemStatus = "pending" | "preparing" | "served";

export type LiveOrderProjection = {
  id: string;
  batchNumber: number;
  status: OrderStatus;
  orderType: OrderFulfillment;
  totalAmount: number;
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  tableId: string | null;
  tableNumber: string | null;
  waiterId: string | null;
  deliveryAddress: string | null;
  deliveryNotes: string | null;
  latitude: number | null;
  longitude: number | null;
  paymentMethod: string;
  source: string;
  orderVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
  customerName: string;
  customerPhone: string;
  paymentStatus: string;
  delayReason: string | null;
  estimatedReadyAt: Date | null;
  waiterName: string | null;
  tableCategoryId: string | null;
  tableCategoryName: string | null;
  rider: { id: string; name: string; phone: string } | null;
  items: {
    id: string;
    orderId: string;
    itemName: string;
    quantity: number;
    status: OrderItemStatus;
    variantName: string | null;
    unitPrice: number;
    subtotal: number;
    selectedAddOns: typeof orderItems.$inferSelect.selectedAddOns;
    specialInstructions: string | null;
    roundNumber: number;
    dealSelections: typeof orderItems.$inferSelect.dealSelections;
  }[];
};

export type LiveOrder = LiveOrderProjection;

type RequestedDealSelection = NonNullable<typeof orderItems.$inferSelect.dealSelections>[number];

function validateDealSnapshot(
  slots: (typeof dealSlots.$inferSelect)[],
  requested: RequestedDealSelection[] | null | undefined,
  catalog: (typeof menuItems.$inferSelect)[],
  variants: (typeof itemVariants.$inferSelect)[],
): NonNullable<typeof orderItems.$inferInsert.dealSelections> {
  const selections = requested ?? [];
  if (slots.length !== selections.length) throw new Error("Choose each item in this deal before adding it.");
  const usedSlotIds = new Set<string>();
  return slots.map((slot, slotIndex) => {
    const selection = selections.find(candidate => candidate.slotId === slot.id);
    if (!selection || usedSlotIds.has(slot.id) || selection.quantity !== slot.quantity) throw new Error("Invalid deal item selection.");
    usedSlotIds.add(slot.id);
    if (slot.isTextOnly || (!slot.menuItemId && !slot.categoryId)) {
      if (selection.type !== "fixed_text" || selection.name !== (slot.fallbackDisplayName || slot.slotName)) throw new Error("Invalid fixed deal item.");
      return { slotIndex, slotId: slot.id, type: "fixed_text", name: slot.fallbackDisplayName || slot.slotName, quantity: slot.quantity };
    }
    if (!selection.menuItemId) throw new Error("Choose an item for each deal slot.");
    const menuItem = catalog.find(candidate => candidate.id === selection.menuItemId && candidate.isAvailable);
    if (!menuItem) throw new Error("The selected deal item is unavailable.");
    const variant = selection.variantId ? variants.find(candidate => candidate.id === selection.variantId && candidate.menuItemId === menuItem.id && candidate.isAvailable) : undefined;
    if (selection.variantId && !variant) throw new Error("The selected deal option is unavailable.");
    if (slot.requiredVariantName && variant?.name !== slot.requiredVariantName) throw new Error(`Choose ${slot.requiredVariantName} for ${slot.slotName}.`);
    if (!slot.requiredVariantName && selection.variantName && !variant) throw new Error("The selected deal option is invalid.");
    if (slot.menuItemId && (selection.type !== "fixed_menu" || slot.menuItemId !== menuItem.id)) throw new Error("This deal requires a specific menu item.");
    if (slot.categoryId && (selection.type !== "variable" || slot.categoryId !== menuItem.categoryId)) throw new Error("The selected item does not match this deal slot.");
    const type = slot.categoryId ? "variable" : "fixed_menu";
    return {
      slotIndex,
      slotId: slot.id,
      type,
      name: `${slot.quantity}× ${menuItem.name}${variant ? ` (${variant.name})` : ""}`,
      menuItemId: menuItem.id,
      ...(variant ? { variantId: variant.id, variantName: variant.name } : {}),
      quantity: slot.quantity,
    };
  });
}

export async function getLiveOrders() {
  const session = await requireManagerPermission("orders", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  noStore();
  try {
    const boardProjection = {
      with: {
        table: {
          columns: { id: true, categoryId: true },
          with: { category: { columns: { name: true } } },
        },
        items: {
          columns: {
            id: true, orderId: true, itemName: true, quantity: true, status: true,
            variantName: true, unitPrice: true, subtotal: true, selectedAddOns: true,
            specialInstructions: true, roundNumber: true, dealSelections: true,
          },
        },
      } as const,
      orderBy: [desc(orders.createdAt), desc(orders.id)],
    };
    // Every active order remains reachable regardless of completed-order
    // volume. The board keeps only the latest 50 recently delivered orders;
    // older/completed records belong in the paginated history screen.
    const [activeOrdersData, recentDeliveredData] = await Promise.all([
      db.query.orders.findMany({
        ...boardProjection,
        where: and(eq(orders.restaurantId, session.restaurantId), notInArray(orders.status, ["delivered", "cancelled", "rejected"])),
      }),
      db.query.orders.findMany({
        ...boardProjection,
        where: and(eq(orders.restaurantId, session.restaurantId), eq(orders.status, "delivered"), gt(orders.updatedAt, new Date(Date.now() - 4 * 60 * 60 * 1000))),
        limit: 51,
      }),
    ]);
    const liveOrdersData = [...activeOrdersData, ...recentDeliveredData.slice(0, 50)];
    const terminalsTruncated = recentDeliveredData.length > 50;

    if (liveOrdersData.length === 0) {
      return { success: true, data: [] as LiveOrderProjection[], truncated: false };
    }

    // Load rider details separately so the tenant boundary is explicit. The
    // orders relation is keyed by user ID and cannot express this predicate.
    const riderIds = [...new Set(liveOrdersData.flatMap((row) => row.riderId ? [row.riderId] : []))];
    const waiterIds = [...new Set(liveOrdersData.flatMap((row) => row.waiterId ? [row.waiterId] : []))];
    const [riders, waiters] = await Promise.all([
      riderIds.length
        ? db.select({ id: users.id, name: users.name, phone: users.phone })
            .from(users)
            .where(and(inArray(users.id, riderIds), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider")))
        : Promise.resolve([]),
      waiterIds.length
        ? db.select({ id: users.id, name: users.name })
            .from(users)
            .where(and(inArray(users.id, waiterIds), eq(users.restaurantId, session.restaurantId), eq(users.role, "waiter")))
        : Promise.resolve([]),
    ]);
    const riderById = new Map(riders.map((rider) => [rider.id, rider]));
    const waiterById = new Map(waiters.map((waiter) => [waiter.id, waiter]));

    const formattedOrders: LiveOrderProjection[] = liveOrdersData.map((row) => ({
      id: row.id,
      batchNumber: row.batchNumber,
      status: row.status,
      orderType: row.orderType,
      totalAmount: row.totalAmount,
      subtotal: row.subtotal,
      deliveryFee: row.deliveryFee,
      discountAmount: row.discountAmount,
      tableId: row.tableId,
      tableNumber: row.tableNumber,
      waiterId: row.waiterId,
      deliveryAddress: row.deliveryAddress,
      deliveryNotes: row.deliveryNotes,
      latitude: row.latitude,
      longitude: row.longitude,
      paymentMethod: row.paymentMethod,
      source: row.source,
      orderVersion: row.orderVersion,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      customerName: row.customerName || "Guest",
      customerPhone: row.customerPhone || "",
      paymentStatus: row.paymentStatus,
      delayReason: row.delayReason,
      estimatedReadyAt: row.estimatedReadyAt,
      waiterName: row.waiterName || (row.waiterId ? waiterById.get(row.waiterId)?.name : null) || null,
      tableCategoryId: row.table?.categoryId ?? null,
      tableCategoryName: row.table?.category.name ?? null,
      rider: row.riderId ? (riderById.get(row.riderId) ?? null) : null,
      items: row.items.map((item) => ({
        id: item.id,
        orderId: item.orderId,
        itemName: item.itemName,
        quantity: item.quantity,
        status: item.status,
        variantName: item.variantName,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        selectedAddOns: Array.isArray(item.selectedAddOns)
          ? item.selectedAddOns.flatMap((addOn) =>
              typeof addOn === "object" && addOn !== null && "name" in addOn && typeof addOn.name === "string"
                ? [{ name: addOn.name }]
                : [],
            )
          : [],
        specialInstructions: item.specialInstructions,
        roundNumber: item.roundNumber ?? 1,
        dealSelections: item.dealSelections,
      })),
    }));

    return { success: true, data: formattedOrders, truncated: terminalsTruncated };
  } catch (error) {
    console.error("Error fetching live orders:", error);
    return { success: false, error: "Failed to fetch live orders" };
  }
}

export type KitchenOrderProjection = {
  id: string;
  batchNumber: number;
  status: OrderStatus;
  orderType: OrderFulfillment;
  orderVersion: number;
  createdAt: Date | null;
  tableNumber: string | null;
  tableCategoryName: string | null;
  delayReason: string | null;
  items: {
    id: string;
    orderId: string;
    itemName: string;
    quantity: number;
    status: OrderItemStatus;
    variantName: string | null;
    selectedAddOns: { name: string }[];
    specialInstructions: string | null;
    roundNumber: number;
    dealSelections: typeof orderItems.$inferSelect.dealSelections;
  }[];
};

/** Kitchen receives preparation data only: no customer contact, address, payment, or totals. */
export async function getKitchenOrders(): Promise<{ success: true; data: KitchenOrderProjection[] } | { success: false; error: string }> {
  const session = await requireKitchen();
  if (!session.restaurantId) throw new Error("No restaurant context");
  noStore();
  try {
    const rows = await db.query.orders.findMany({
      columns: { id: true, batchNumber: true, status: true, orderType: true, orderVersion: true, createdAt: true, tableNumber: true, delayReason: true },
      where: and(
        eq(orders.restaurantId, session.restaurantId),
        inArray(orders.status, ["approved", "preparing", "delayed"]),
      ),
      with: {
        table: { columns: { id: true, categoryId: true }, with: { category: { columns: { name: true } } } },
        items: { columns: {
          id: true, orderId: true, itemName: true, quantity: true, status: true,
          variantName: true, selectedAddOns: true, specialInstructions: true,
          roundNumber: true, dealSelections: true,
        } },
      },
      orderBy: [asc(orders.createdAt), asc(orders.id)],
    });
    return { success: true, data: rows.map((row) => ({
      id: row.id,
      batchNumber: row.batchNumber,
      status: row.status,
      orderType: row.orderType,
      orderVersion: row.orderVersion,
      createdAt: row.createdAt,
      tableNumber: row.tableNumber,
      tableCategoryName: row.table?.category.name ?? null,
      delayReason: row.delayReason,
      items: row.items.map((item) => ({
        id: item.id, orderId: item.orderId, itemName: item.itemName,
        quantity: item.quantity, status: item.status, variantName: item.variantName,
        selectedAddOns: Array.isArray(item.selectedAddOns)
          ? item.selectedAddOns.flatMap((addOn) =>
              typeof addOn === "object" && addOn !== null && "name" in addOn && typeof addOn.name === "string"
                ? [{ name: addOn.name }]
                : [],
            )
          : [],
        specialInstructions: item.specialInstructions, roundNumber: item.roundNumber ?? 1,
        dealSelections: item.dealSelections,
      })),
    })) };
  } catch (error) {
    console.error("Error fetching kitchen orders:", error);
    return { success: false, error: "Kitchen orders could not be loaded." };
  }
}

export async function updateLiveOrderStatus(orderId: string, currentVersion: number, newStatus: OrderStatus, etaMinutes?: number, delayReason?: string) {
  const session = await requireKitchen();
  if (!session.restaurantId) throw new Error("No restaurant context");
  const isKitchen = session.role === "kitchen";
  if (!isKitchen && !hasPermission(session, "orders", "update")) {
    return { success: false, message: "You do not have permission to update orders." };
  }
  const parsedDelayReason = z.string().trim().min(1).max(255).safeParse(delayReason ?? "");
  if (!z.string().min(1).max(12).safeParse(orderId).success || !Number.isInteger(currentVersion) || currentVersion < 1 || !z.enum(orderStatusEnum.enumValues).safeParse(newStatus).success || (etaMinutes !== undefined && (!Number.isInteger(etaMinutes) || etaMinutes < 1 || etaMinutes > 720)) || (newStatus === "delayed" && !parsedDelayReason.success)) {
    return { success: false, message: "Invalid order status update." };
  }
  try {
    let changed = false;
    await db.transaction(async (tx) => {
      const [currentOrder] = await tx.select().from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId)))
        .for("update");
      if (!currentOrder) throw new Error("Order not found");
      if (currentOrder.orderVersion !== currentVersion) throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      if (currentOrder.status === newStatus) return;
      const allowed = isKitchen
        ? canKitchenTransition(currentOrder.status, newStatus)
        : canTransitionForFulfillment(currentOrder.status, newStatus, currentOrder.orderType);
      if (!allowed) throw new Error(`INVALID_STATE_TRANSITION: This order cannot move from ${currentOrder.status} to ${newStatus}.`);
      if (newStatus === "out_for_delivery" && currentOrder.orderType === "delivery" && !currentOrder.riderId) throw new Error("RIDER_REQUIRED: Assign a rider before dispatching this delivery order.");
      if (newStatus === "approved" && currentOrder.status !== "pending") throw new Error("Only pending orders can be approved.");
      const updatePayload: Partial<typeof orders.$inferInsert> = {
        status: newStatus,
        updatedAt: new Date(),
        ...(newStatus === "delayed" ? { delayReason: parsedDelayReason.data } : {}),
      };
      if (etaMinutes !== undefined) updatePayload.estimatedReadyAt = new Date(Date.now() + etaMinutes * 60_000);
      const updated = await tx.update(orders).set({ ...updatePayload, orderVersion: sql<number>`${orders.orderVersion} + 1` })
        .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId))).returning({ id: orders.id });
      if (!updated.length) throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      await tx.insert(orderStatusHistory).values({ orderId, fromStatus: currentOrder.status, toStatus: newStatus, source: "admin", changedBy: session.id });
      changed = true;
    });
    if (changed) await writeActivityLog(newStatus === "delayed" ? "Order Marked Delayed" : "Order Status Updated", "order", orderId, { newStatus, etaMinutes, ...(newStatus === "delayed" ? { delayReason: parsedDelayReason.data } : {}) });
    return { success: true };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to update order status" };
  }
}

export async function archiveLiveOrder(orderId: string, currentVersion: number) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const result = await db.update(orders)
      .set({ updatedAt: new Date(Date.now() - 5 * 60 * 60 * 1000), orderVersion: sql<number>`${orders.orderVersion} + 1` })
      .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId), eq(orders.status, "delivered")))
      .returning({ id: orders.id });
    if (!result.length) throw new Error("Order changed or is not completed; refresh and try again.");
    await writeActivityLog("Completed Order Archived", "order", orderId, { changedBy: session.id });
    return { success: true, message: "Order archived successfully" };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to archive order" };
  }
}

export async function updateOrderItemStatus(itemId: string, newStatus: OrderItemStatus) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!z.string().uuid().safeParse(itemId).success || !z.enum(orderItemStatusEnum.enumValues).safeParse(newStatus).success) return { success: false, message: "Invalid item status update." };
  try {
    let parentOrderId: string | null = null;
    await db.transaction(async (tx) => {
      const [item] = await tx.select({ id: orderItems.id, orderId: orderItems.orderId, status: orderItems.status })
        .from(orderItems).innerJoin(orders, eq(orderItems.orderId, orders.id))
        .where(and(eq(orderItems.id, itemId), eq(orders.restaurantId, session.restaurantId))).for("update");
      if (!item) throw new Error("Order item not found.");
      const [parentOrder] = await tx.select({ status: orders.status }).from(orders).where(and(
        eq(orders.id, item.orderId), eq(orders.restaurantId, session.restaurantId),
      )).limit(1);
      if (!parentOrder || ["delivered", "cancelled", "rejected"].includes(parentOrder.status)) {
        throw new Error("Items on completed or cancelled orders are locked.");
      }
      const allowed: Record<OrderItemStatus, readonly OrderItemStatus[]> = { pending: ["preparing", "served"], preparing: ["served"], served: [] };
      if (item.status !== newStatus && !allowed[item.status].includes(newStatus)) throw new Error(`Invalid item status change from ${item.status} to ${newStatus}.`);
      if (item.status === newStatus) return;
      parentOrderId = item.orderId;
      await tx.update(orderItems).set({ status: newStatus }).where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, item.orderId)));
      await tx.update(orders).set({ updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1` })
        .where(and(eq(orders.id, item.orderId), eq(orders.restaurantId, session.restaurantId)));
    });
    await writeActivityLog("Order Item Status Updated", "order_item", itemId, { newStatus, orderId: parentOrderId });
    return { success: true };
  } catch (error: unknown) {
    console.error("Error updating item status:", error);
    return { success: false, message: error instanceof Error ? error.message : "Failed to update item status" };
  }
}

export async function appendItemsToOrder(
  orderId: string,
  currentVersion: number,
  items: {
    menuItemId: string;
    variantId?: string | null;
    itemName: string;
    variantName?: string | null;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    selectedAddOns?: Record<string, unknown>[] | null;
    specialInstructions?: string | null;
  }[]
) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const inputSchema = z.array(z.object({
      menuItemId: z.string().uuid(),
      variantId: z.string().uuid().nullable().optional(),
      variantName: z.string().max(100).nullable().optional(),
      quantity: z.number().int().min(1).max(100),
      selectedAddOns: z.array(z.object({ id: z.string().uuid() })).max(20).nullable().optional(),
      specialInstructions: z.string().max(500).nullable().optional(),
    })).min(1).max(50);
    const parsed = inputSchema.safeParse(items);
    if (!parsed.success || parsed.data.reduce((sum, item) => sum + item.quantity, 0) > 200) {
      return { success: false, message: "Invalid order items." };
    }
    const validatedItems = parsed.data;
    // Get current order and items to determine round number and totals
    const currentOrder = await db.query.orders.findFirst({
      where: and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId!)),
      with: { items: true },
    });

    if (!currentOrder) throw new Error("Order not found");
    if (["paid", "collected_by_rider", "refunded"].includes(currentOrder.paymentStatus)) throw new Error("Settled orders are financially locked. Record a separate adjustment before changing their value.");

    const menuItemIds = [...new Set(validatedItems.map((item) => item.menuItemId))];
    const [catalogItems, variants, addOns] = await Promise.all([
      db.select().from(menuItems).where(and(inArray(menuItems.id, menuItemIds), eq(menuItems.restaurantId, session.restaurantId), eq(menuItems.isAvailable, true))),
      db.select().from(itemVariants).where(and(inArray(itemVariants.menuItemId, menuItemIds), eq(itemVariants.isAvailable, true))),
      db.select().from(itemAddOns).where(and(inArray(itemAddOns.menuItemId, menuItemIds), eq(itemAddOns.isAvailable, true))),
    ]);
    if (catalogItems.length !== menuItemIds.length) return { success: false, message: "One or more items are no longer available." };

    const maxRound = Math.max(...currentOrder.items.map(i => i.roundNumber || 1), 1);
    const newRoundNumber = maxRound + 1;

    let additionalSubtotal = 0;

    const itemsToInsert = validatedItems.map(item => {
      const catalogItem = catalogItems.find((entry) => entry.id === item.menuItemId)!;
      let unitPrice = catalogItem.basePrice;
      let variantName: string | null = null;
      let variantId: string | null = null;
      if (item.variantId || item.variantName) {
        const variant = variants.find((entry) => entry.menuItemId === item.menuItemId &&
          (item.variantId ? entry.id === item.variantId : entry.name === item.variantName));
        if (!variant) throw new Error("Selected variant is unavailable.");
        unitPrice = variant.price;
        variantName = variant.name;
        variantId = variant.id;
      }
      const selectedAddOns = (item.selectedAddOns ?? []).map((requested) => {
        const addOn = addOns.find((entry) => entry.id === requested.id && entry.menuItemId === item.menuItemId);
        if (!addOn) throw new Error("Selected extra is unavailable.");
        unitPrice += addOn.price;
        return { id: addOn.id, name: addOn.name, price: addOn.price };
      });
      const subtotal = unitPrice * item.quantity;
      additionalSubtotal += subtotal;
      return {
        orderId,
        menuItemId: item.menuItemId,
        variantId,
        itemName: catalogItem.name,
        variantName,
        quantity: item.quantity,
        unitPrice,
        subtotal,
        status: "pending" as OrderItemStatus,
        roundNumber: newRoundNumber,
        selectedAddOns: selectedAddOns.length ? selectedAddOns : null,
        specialInstructions: item.specialInstructions,
      };
    });

    await db.transaction(async (tx) => {
      await tx.insert(orderItems).values(itemsToInsert);
      
      const newSubtotal = currentOrder.subtotal + additionalSubtotal;
      const newTotal = newSubtotal + currentOrder.deliveryFee - currentOrder.discountAmount;

      const result = await tx.update(orders)
        .set({ 
          subtotal: newSubtotal, 
          totalAmount: newTotal,
          updatedAt: new Date(),
          orderVersion: sql<number>`${orders.orderVersion} + 1`
        })
        .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId!)))
        .returning();
        
      if (result.length === 0) {
        throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      }
    });

    return { success: true };
  } catch (error) {
    console.error("Error appending items:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Failed to append items to order",
    };
  }
}

export async function markOrderPaid(orderId: string, currentVersion: number) {
  const session = await requireManagerPermission("finance", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const result = await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${`register:${session.restaurantId}`}))`);
      const [activeShift] = await tx.select({ id: registerShifts.id }).from(registerShifts)
        .where(and(eq(registerShifts.status, "open"), eq(registerShifts.restaurantId, session.restaurantId!))).limit(1);
      if (!activeShift) throw new Error("Cannot receive cash because no register shift is open.");
      const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId))).limit(1).for("update");
      if (order?.paymentStatus === "paid") return [{ id: order.id }];
      if (!order || order.orderVersion !== currentVersion || order.paymentStatus !== "unpaid" || ["cancelled", "rejected"].includes(order.status)) return [];
      if (order.totalAmount > 0) await tx.insert(financialEvents).values({ restaurantId: session.restaurantId!, orderId: order.id, shiftId: activeShift.id,
        type: "payment", direction: "in", amount: order.totalAmount, paymentMethod: order.paymentMethod,
        idempotencyKey: `order-payment:${order.id}`, recordedBy: session.id,
      }).onConflictDoNothing();
      return tx.update(orders)
        .set({ paymentStatus: "paid", updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1` })
        .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId), eq(orders.paymentStatus, "unpaid")))
        .returning({ id: orders.id });
    });
    if (!result.length) throw new Error("Order was already paid, cancelled, or changed. Refresh and try again.");
    await writeActivityLog("Order Marked Paid", "order", orderId, { changedBy: session.id });
    return { success: true };
  } catch (error: unknown) {
    console.error("Error marking order paid:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to mark order as paid" };
  }
}

export async function getAvailableRiders() {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const activeAssignments = db.select({
      riderId: orders.riderId,
      activeDeliveryCount: count().as("active_delivery_count"),
    }).from(orders).where(and(
      eq(orders.restaurantId, session.restaurantId),
      eq(orders.orderType, "delivery"),
      notInArray(orders.status, ["delivered", "cancelled", "rejected"]),
      isNotNull(orders.riderId),
    )).groupBy(orders.riderId).as("active_assignments");
    const riders = await db.select({
        id: users.id,
        name: users.name,
        phone: users.phone,
        activeDeliveryCount: sql<number>`coalesce(${activeAssignments.activeDeliveryCount}, 0)::int`,
      }).from(users)
      .innerJoin(riderProfiles, eq(riderProfiles.userId, users.id))
      .leftJoin(activeAssignments, eq(activeAssignments.riderId, users.id))
      .where(and(eq(users.role, "rider"), eq(users.isActive, true), eq(users.restaurantId, session.restaurantId), eq(riderProfiles.status, "available")))
      .orderBy(sql`coalesce(${activeAssignments.activeDeliveryCount}, 0) asc`, asc(users.name), asc(users.id));
    return { success: true, data: riders };
  } catch (error) {
    console.error("Error fetching available riders:", error);
    return { success: false, error: "Failed to fetch available riders" };
  }
}

export async function assignRiderToOrder(orderId: string, currentVersion: number, riderId: string) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!Number.isInteger(currentVersion) || currentVersion < 1 || !z.string().uuid().safeParse(riderId).success) return { success: false, error: "Invalid rider assignment." };
  try {
    const assignedRider = await db.transaction(async tx => {
      const [order] = await tx.select().from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId))).for("update");
      if (!order) throw new Error("Order not found");
      if (order.orderVersion !== currentVersion) throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      if (order.orderType !== "delivery" || !["approved", "preparing", "ready_for_pickup", "delayed"].includes(order.status)) throw new Error("Assign a rider after the order is approved and before dispatch.");
      if (order.riderId === riderId) return { id: riderId, name: "", phone: "", previousRiderName: null, unchanged: true };
      const [rider] = await tx.select({ id: users.id, name: users.name, phone: users.phone }).from(users)
        .where(and(eq(users.id, riderId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider"), eq(users.isActive, true))).for("update");
      if (!rider) throw new Error("Rider not found or inactive.");
      const [profile] = await tx.select({ status: riderProfiles.status }).from(riderProfiles).where(eq(riderProfiles.userId, rider.id)).limit(1);
      if (profile?.status !== "available") throw new Error("Rider is offline or unavailable.");
      const [previousRider] = order.riderId ? await tx.select({ name: users.name }).from(users).where(and(
        eq(users.id, order.riderId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider"),
      )).limit(1) : [];
      const changed = await tx.update(orders).set({ riderId, updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1` })
        .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId))).returning({ id: orders.id });
      if (!changed.length) throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      return { ...rider, previousRiderName: previousRider?.name ?? null, unchanged: false };
    });
    if (!assignedRider.unchanged) await writeActivityLog("Delivery Rider Assigned", "order", orderId, {
      previousRiderName: assignedRider.previousRiderName,
      riderId: assignedRider.id,
      riderName: assignedRider.name,
    });
    return { success: true, riderPhone: assignedRider.phone, riderName: assignedRider.name };
  } catch (error: unknown) {
    console.error("Error assigning rider to order:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to assign rider" };
  }
}

export async function unassignRiderFromOrder(orderId: string, currentVersion: number) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!z.string().min(1).max(12).safeParse(orderId).success || !Number.isInteger(currentVersion) || currentVersion < 1) {
    return { success: false, error: "Invalid rider assignment request." };
  }
  try {
    const changed = await db.transaction(async (tx) => {
      const [order] = await tx.select({ riderId: orders.riderId, status: orders.status, orderType: orders.orderType, orderVersion: orders.orderVersion })
        .from(orders).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId))).for("update");
      if (!order) throw new Error("Order not found.");
      if (order.orderVersion !== currentVersion) throw new Error("CONCURRENCY_CONFLICT: This order's rider assignment changed. Refresh to load the latest assignment.");
      if (order.orderType !== "delivery" || !["approved", "preparing", "ready_for_pickup", "delayed"].includes(order.status)) {
        throw new Error("Riders can only be unassigned before the delivery is dispatched.");
      }
      if (!order.riderId) return null;
      const [previousRider] = await tx.select({ name: users.name }).from(users).where(and(
        eq(users.id, order.riderId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider"),
      )).limit(1);
      const [updated] = await tx.update(orders).set({ riderId: null, updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1` })
        .where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId), eq(orders.orderVersion, currentVersion))).returning({ id: orders.id });
      if (!updated) throw new Error("CONCURRENCY_CONFLICT: This order's rider assignment changed. Refresh to load the latest assignment.");
      return previousRider?.name ?? null;
    });
    if (changed !== null) await writeActivityLog("Delivery Rider Unassigned", "order", orderId, { previousRiderName: changed });
    return { success: true };
  } catch (error) {
    console.error("Error unassigning rider:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to unassign rider." };
  }
}



/** Returns menu items with variants for manual order entry */
export async function getMenuForManualOrder() {
  const session = await requireAdmin();
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const items = await db.query.menuItems.findMany({
      where: and(eq(menuItems.isAvailable, true), eq(menuItems.restaurantId, session.restaurantId!)),
      with: {
        category: true,
        variants: true,
      },
      orderBy: [asc(menuItems.name)],
    });
    return { success: true, data: items };
  } catch (error) {
    console.error("Error fetching menu for manual order:", error);
    return { success: false, error: "Failed to fetch menu" };
  }
}

// -----------------------------------------------------------------------------
// POS Manual Order Creation
// -----------------------------------------------------------------------------

export async function getStaffWaiters() {
  const session = await requireAdmin();
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const staff = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(and(eq(users.role, "waiter"), eq(users.isActive, true), eq(users.restaurantId, session.restaurantId!)))
      .orderBy(asc(users.name));
    return { success: true, data: staff };
  } catch (error) {
    console.error("Error fetching staff waiters:", error);
    return { success: false, error: "Failed to fetch staff" };
  }
}

const manualOrderSchema = z.object({
  orderType: z.enum(["delivery", "pickup", "dine_in"]),
  customerPhone: z.string().trim().max(20).optional().refine(
    (value) => !value || isValidPakistaniMobile(value),
    { message: "Enter a valid Pakistani mobile number (03…, 923…, or +92…)." },
  ),
  customerName: z.string().trim().max(120).optional(),
  deliveryAddress: z.string().trim().max(1000).optional(),
  deliveryNotes: z.string().trim().max(1000).optional(),
  tableNumber: z.string().trim().max(20).optional(),
  tableId: z.preprocess(value => value === "" ? undefined : value, z.string().uuid().optional()),
  tableSessionId: z.preprocess(value => value === "" ? undefined : value, z.string().uuid().optional()),
  waiterId: z.preprocess(value => value === "" ? undefined : value, z.string().uuid().nullable().optional()),
  deliveryFee: z.number().int().min(0).max(10_000_000).default(0),
  discountAmount: z.number().int().min(0).max(10_000_000).default(0),
  idempotencyKey: z.string().uuid().optional(),
  paymentMethod: z.enum(["COD", "Cash", "Card", "JazzCash", "EasyPaisa", "Bank"]).default("Cash"),
  paymentStatus: z.enum(["paid", "unpaid"]).default("unpaid"),
  items: z.array(z.object({
    menuItemId: z.string().refine(value => value.startsWith("deal-") ? z.string().uuid().safeParse(value.slice(5)).success : z.string().uuid().safeParse(value).success, "Invalid menu item."),
    name: z.string().max(150).optional(),
    variantId: z.string().uuid().optional().nullable(),
    quantity: z.number().int().min(1).max(100),
    unitPrice: z.number().optional(),
    selectedAddOns: z.array(z.string().uuid()).max(20).refine(ids => new Set(ids).size === ids.length, "An extra can only be selected once.").optional(),
    specialInstructions: z.string().max(500).optional(),
    dealSelections: z.array(z.object({
      slotIndex: z.number().int().min(0).max(30), slotId: z.string().uuid().optional(),
      type: z.enum(["fixed_text", "fixed_menu", "variable"]), name: z.string().max(150),
      menuItemId: z.string().uuid().optional(), variantId: z.string().uuid().optional(),
      variantName: z.string().max(100).optional(), quantity: z.number().int().min(1).max(100),
    })).max(30).nullable().optional(),
  })).min(1).max(100),
}).superRefine((data, ctx) => {
  if (data.orderType === "dine_in") {
    if (!data.waiterId || data.waiterId.trim() === "") {
      ctx.addIssue({ path: ["waiterId"], message: "Waiter is required for Dine-In orders", code: z.ZodIssueCode.custom });
    }
    if (!data.tableId || data.tableId.trim() === "") {
      ctx.addIssue({ path: ["tableId"], message: "Table is required for Dine-In orders", code: z.ZodIssueCode.custom });
    }
  }
  if (data.orderType === "delivery") {
    if (!data.customerName || data.customerName.trim() === "") {
      ctx.addIssue({ path: ["customerName"], message: "Customer Name is required for Delivery", code: z.ZodIssueCode.custom });
    }
    if (!data.customerPhone || data.customerPhone.trim() === "") {
      ctx.addIssue({ path: ["customerPhone"], message: "Customer Phone is required for Delivery", code: z.ZodIssueCode.custom });
    }
    if (!data.deliveryAddress || data.deliveryAddress.trim() === "") {
      ctx.addIssue({ path: ["deliveryAddress"], message: "Delivery Address is required for Delivery", code: z.ZodIssueCode.custom });
    }
  }
  if (data.orderType === "pickup") {
    if (!data.customerName || data.customerName.trim() === "") {
      ctx.addIssue({ path: ["customerName"], message: "Customer Name is required for Pickup", code: z.ZodIssueCode.custom });
    }
    if (!data.customerPhone || data.customerPhone.trim() === "") {
      ctx.addIssue({ path: ["customerPhone"], message: "Customer Phone is required for Pickup", code: z.ZodIssueCode.custom });
    }
  }
});

export async function createManualOrder(payload: z.infer<typeof manualOrderSchema>) {
  const session = await requireManagerPermission("orders", "create");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    // Enforce open shift for POS orders (Dine-In, Pickup, Delivery created manually)
    const validated = manualOrderSchema.parse(payload);
    if (validated.paymentStatus === "paid" && !hasPermission(session, "finance", "update")) {
      return { success: false, error: "Finance permission is required to create a paid order." };
    }
    if (validated.orderType !== "delivery" && validated.deliveryFee !== 0) throw new Error("Only delivery orders can have a delivery fee.");
    if (validated.orderType !== "dine_in" && (validated.tableId || validated.waiterId)) throw new Error("Tables and waiters can only be assigned to dine-in orders.");
    if (validated.idempotencyKey) {
      const existing = await db.query.orders.findFirst({ where: and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.idempotencyKey, validated.idempotencyKey),
      ) });
      if (existing) return { success: true, orderId: existing.id, duplicate: true };
    }

    // Fetch live menu prices for security — scoped to items in the order only
    // Filter out deals (IDs starting with "deal-") for DB queries, as they're not real menu items
    const orderedMenuIds = [...new Set(validated.items.flatMap(item => [
      ...(!item.menuItemId.startsWith("deal-") ? [item.menuItemId] : []),
      ...(item.dealSelections ?? []).flatMap(selection => selection.menuItemId ? [selection.menuItemId] : []),
    ]))];
    const dealIds = [...new Set(validated.items.filter(i => i.menuItemId.startsWith("deal-")).map(i => i.menuItemId.slice(5)))];
    const [menuItemsList, variantsList, addOnsList, dealRows] = await Promise.all([
      orderedMenuIds.length ? db.select().from(menuItems).where(and(inArray(menuItems.id, orderedMenuIds), eq(menuItems.restaurantId, session.restaurantId), eq(menuItems.isAvailable, true))) : Promise.resolve([]),
      orderedMenuIds.length ? db.select().from(itemVariants).where(inArray(itemVariants.menuItemId, orderedMenuIds)) : Promise.resolve([]),
      orderedMenuIds.length ? db.select().from(itemAddOns).where(inArray(itemAddOns.menuItemId, orderedMenuIds)) : Promise.resolve([]),
      dealIds.length ? db.select().from(deals).where(and(inArray(deals.id, dealIds), eq(deals.restaurantId, session.restaurantId), eq(deals.isActive, true), eq(deals.isArchived, false))) : Promise.resolve([]),
    ]);
    if (menuItemsList.length !== orderedMenuIds.length) throw new Error("One or more menu items are unavailable.");
    if (dealRows.length !== dealIds.length) throw new Error("One or more deals are unavailable.");
    const now = new Date();
    for (const deal of dealRows) {
      if ((deal.validFrom && deal.validFrom > now) || (deal.validUntil && deal.validUntil < now)) throw new Error(`Deal ${deal.name} is not currently available.`);
    }
    const dealSlotRows = dealIds.length ? await db.select().from(dealSlots).where(inArray(dealSlots.dealId, dealIds)) : [];
    const dealMap = new Map(dealRows.map(deal => [deal.id, deal]));
    
    let subtotal = 0;
    const orderItemsToInsert: {
      menuItemId: string | null;
      variantId: string | null;
      itemName: string;
      variantName: string | null;
      quantity: number;
      unitPrice: number;
      selectedAddOns: { id: string; name: string; price: number }[] | null;
      specialInstructions: string | null;
      dealSelections: typeof orderItems.$inferInsert.dealSelections;
      subtotal: number;
      status: "pending";
    }[] = [];
    
    for (const item of validated.items) {
      // Handle deals (menuItemId starts with "deal-")
      const isDeal = item.menuItemId.startsWith("deal-");
      
      let itemPrice: number;
      let itemName: string;
      let variantName: string | null = null;
      
      let dealSelections: typeof orderItems.$inferInsert.dealSelections = null;
      if (isDeal) {
        const dealId = item.menuItemId.slice(5);
        const deal = dealMap.get(dealId);
        if (!deal) throw new Error("Deal is unavailable.");
        const slots = dealSlotRows.filter(slot => slot.dealId === dealId);
        dealSelections = validateDealSnapshot(slots, item.dealSelections, menuItemsList, variantsList);
        itemName = deal.name;
        itemPrice = deal.dealPrice;
        variantName = "Deal";
      } else {
        const dbItem = menuItemsList.find(m => m.id === item.menuItemId);
        if (!dbItem) throw new Error(`Menu item not found: ${item.menuItemId}`);
        
        itemPrice = dbItem.basePrice;
        itemName = dbItem.name;
        
        if (item.variantId) {
          const dbVariant = variantsList.find(v => v.id === item.variantId && v.menuItemId === dbItem.id && v.isAvailable);
          if (!dbVariant) throw new Error("Selected menu option is unavailable.");
          itemPrice = dbVariant.price;
          variantName = dbVariant.name;
        }
      }
      
      let addOnPriceTotal = 0;
      const selectedAddOnObjects: { id: string; name: string; price: number }[] = [];
      if (item.selectedAddOns && item.selectedAddOns.length > 0) {
        for (const addOnId of item.selectedAddOns) {
          const dbAddOn = addOnsList.find(a => a.id === addOnId && a.menuItemId === item.menuItemId && a.isAvailable);
          if (!dbAddOn) throw new Error("One or more selected extras are unavailable.");
          addOnPriceTotal += dbAddOn.price;
          selectedAddOnObjects.push({ id: dbAddOn.id, name: dbAddOn.name, price: dbAddOn.price });
        }
      }
      
      const itemSubtotal = (itemPrice + addOnPriceTotal) * item.quantity;
      subtotal += itemSubtotal;
      if (!Number.isSafeInteger(itemSubtotal) || itemSubtotal < 0 || itemSubtotal > 2_000_000_000 || subtotal > 2_000_000_000) {
        throw new Error("Order total is above the supported limit.");
      }
      
      orderItemsToInsert.push({
        menuItemId: isDeal ? null : item.menuItemId,
        variantId: isDeal ? null : item.variantId || null,
        itemName,
        variantName,
        quantity: item.quantity,
        unitPrice: itemPrice,
        selectedAddOns: selectedAddOnObjects.length > 0 ? selectedAddOnObjects : null,
        specialInstructions: item.specialInstructions || null,
        dealSelections,
        subtotal: itemSubtotal,
        status: "pending" as const,
      });
    }
    
    // Check manual discount limit for managers (now that subtotal is calculated)
    if (session.role === "manager" && validated.discountAmount > 0) {
      const maxDiscountPct = session.permissions.maxDiscountPercentage || 0;
      const calcMaxDiscount = Math.round((subtotal * maxDiscountPct) / 100);
      if (validated.discountAmount > calcMaxDiscount) {
        throw new Error(`UNAUTHORIZED: Your discount limit is ${maxDiscountPct}%. Maximum allowed discount for this order is Rs. ${calcMaxDiscount}.`);
      }
    }

    if (validated.discountAmount > subtotal) throw new Error("Discount cannot exceed the item subtotal.");
    const totalAmount = subtotal + validated.deliveryFee - validated.discountAmount;
    
    let customerId: string | null = null;
    let finalCustomerName = validated.customerName || "Walk-in Guest";
    const finalCustomerPhone = validated.customerPhone?.trim() || null;
    if (validated.orderType !== "dine_in" && !finalCustomerPhone) throw new Error("A customer phone number is required for delivery and pickup orders.");
    if (finalCustomerPhone) {
      const phoneKey = normalizePakistaniPhone(finalCustomerPhone);
      const [blocked] = await db.select({ id: customerPhoneBlocks.id }).from(customerPhoneBlocks).where(and(
        eq(customerPhoneBlocks.restaurantId, session.restaurantId),
        eq(customerPhoneBlocks.phone, phoneKey),
      )).limit(1);
      if (blocked) throw new Error("Orders from this phone number are blocked. Review the customer record before proceeding.");
    }

    const orderId = `ORD-${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
    
    let finalWaiterId = validated.waiterId || null;
    if (!finalWaiterId && session.role === "waiter") {
      finalWaiterId = session.id;
    }

    await db.transaction(async (tx) => {
      // Shared tenant lock lets independent order creates run concurrently while
      // excluding a shift close (which takes the corresponding exclusive lock).
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${`register:${session.restaurantId}`}))`);
      const [activeShift] = await tx.select({ id: registerShifts.id }).from(registerShifts)
        .where(and(eq(registerShifts.status, "open"), eq(registerShifts.restaurantId, session.restaurantId)))
        .limit(1);
      if (!activeShift) throw new Error("UNAUTHORIZED: Open this restaurant's cash register before creating an order.");

    if (validated.tableId) {
        if (validated.orderType !== "dine_in") throw new Error("Only dine-in orders can be assigned to a table.");
        const [table] = await tx.select().from(restaurantTables)
          .where(and(eq(restaurantTables.id, validated.tableId), eq(restaurantTables.restaurantId, session.restaurantId), eq(restaurantTables.isActive, true)))
          .for("update");
        if (!table) throw new Error("Selected table is unavailable.");
        if (validated.tableSessionId) {
          const [activeSession] = await tx.select({ id: restaurantTableSessions.id }).from(restaurantTableSessions).where(and(
            eq(restaurantTableSessions.id, validated.tableSessionId),
            eq(restaurantTableSessions.restaurantId, session.restaurantId),
            eq(restaurantTableSessions.tableId, table.id),
            eq(restaurantTableSessions.isOpen, true),
          )).for("update");
          if (!activeSession) throw new Error("That dine-in session is no longer open. Refresh the table list.");
        } else {
          const [activeSession] = await tx.select({ id: restaurantTableSessions.id }).from(restaurantTableSessions).where(and(
            eq(restaurantTableSessions.restaurantId, session.restaurantId),
            eq(restaurantTableSessions.tableId, table.id),
            eq(restaurantTableSessions.isOpen, true),
          )).limit(1);
          const [legacyActiveOrder] = await tx.select({ id: orders.id }).from(orders).where(and(
            eq(orders.restaurantId, session.restaurantId), eq(orders.orderType, "dine_in"),
            or(eq(orders.tableId, table.id), and(isNull(orders.tableId), eq(orders.tableNumber, table.name))),
            isNull(orders.tableSessionId), notInArray(orders.status, ["delivered", "cancelled", "rejected"]),
          )).limit(1);
          if (activeSession || legacyActiveOrder) throw new Error("This table already has an open dine-in session. Choose its ‘Add another order’ option to create a separate kitchen batch.");
        }
      }

      const finalWaiterId = validated.waiterId || (session.role === "waiter" ? session.id : null);
      if (finalWaiterId) {
        const [waiter] = await tx.select({ id: users.id }).from(users)
          .where(and(eq(users.id, finalWaiterId), eq(users.restaurantId, session.restaurantId), eq(users.role, "waiter"), eq(users.isActive, true))).limit(1);
        if (!waiter) throw new Error("Selected waiter is unavailable.");
      }

      if (finalCustomerPhone) {
        const [existingCustomer] = await tx.select({ id: users.id, name: users.name })
          .from(users).where(and(eq(users.phone, finalCustomerPhone), eq(users.restaurantId, session.restaurantId), eq(users.role, "customer"))).limit(1);
        if (existingCustomer) {
          customerId = existingCustomer.id;
          finalCustomerName = existingCustomer.name || finalCustomerName;
        } else {
          const [createdCustomer] = await tx.insert(users).values({ restaurantId: session.restaurantId, name: finalCustomerName, phone: finalCustomerPhone, role: "customer" })
            .onConflictDoNothing({ target: users.phone }).returning({ id: users.id });
          if (createdCustomer) customerId = createdCustomer.id;
        }
      }

      let tableSessionId: string | null = null;
      let batchNumber = 1;
      if (validated.orderType === "dine_in" && validated.tableId) {
        if (validated.tableSessionId) {
          tableSessionId = validated.tableSessionId;
          const [previousBatch] = await tx.select({ maxBatch: sql<number>`coalesce(max(${orders.batchNumber}), 0)::int` }).from(orders)
            .where(and(eq(orders.restaurantId, session.restaurantId), eq(orders.tableSessionId, tableSessionId)));
          batchNumber = previousBatch.maxBatch + 1;
        } else {
          const [sessionRow] = await tx.insert(restaurantTableSessions).values({
            restaurantId: session.restaurantId,
            tableId: validated.tableId,
            openedBy: session.id,
          }).returning({ id: restaurantTableSessions.id });
          if (!sessionRow) throw new Error("Could not open the dine-in table session.");
          tableSessionId = sessionRow.id;
        }
      } else if (validated.tableSessionId) {
        throw new Error("Only dine-in orders can join a table session.");
      }

      await tx.insert(orders).values({
        id: orderId,
        restaurantId: session.restaurantId!,
        trackingToken: crypto.randomUUID(),
        idempotencyKey: validated.idempotencyKey ?? null,
        customerId,
        customerName: finalCustomerName,
        customerPhone: finalCustomerPhone,
        orderType: validated.orderType,
        tableId: (validated.tableId && validated.tableId.trim() !== "") ? validated.tableId : null,
        tableSessionId,
        batchNumber,
        tableNumber: (validated.tableNumber && validated.tableNumber.trim() !== "") ? validated.tableNumber : null,
        waiterId: (finalWaiterId && finalWaiterId.trim() !== "") ? finalWaiterId : null,
        waiterName: null, // Legacy field kept for backward compat
        createdById: session.id,
        deliveryAddress: validated.deliveryAddress ?? null,
        deliveryNotes: validated.deliveryNotes ?? null,
        status: "approved",
        source: "admin",
        paymentMethod: validated.paymentMethod,
        paymentStatus: validated.paymentStatus,
        subtotal,
        deliveryFee: validated.deliveryFee,
        discountAmount: validated.discountAmount,
        totalAmount: Math.max(0, totalAmount),
      });
      if (validated.paymentStatus === "paid" && totalAmount > 0) {
        await tx.insert(financialEvents).values({
          restaurantId: session.restaurantId!, orderId, shiftId: activeShift.id,
          type: "payment", direction: "in", amount: totalAmount, paymentMethod: validated.paymentMethod,
          idempotencyKey: `manual-order-payment:${orderId}`, recordedBy: session.id,
        });
      }

      // Insert all order items atomically with the order header.
      // If any item insert fails the entire order is rolled back — no phantom headers.
      if (orderItemsToInsert.length > 0) {
        await tx.insert(orderItems).values(orderItemsToInsert.map((oi) => ({ orderId, ...oi })));
      }
      await tx.insert(orderStatusHistory).values({ orderId, fromStatus: null, toStatus: "approved", source: "admin", changedBy: session.id });
    });

    await writeActivityLog("Manual Order Created", "order", orderId, {
      source: "admin",
      itemCount: orderItemsToInsert.length,
      subtotal,
      discountAmount: validated.discountAmount,
      previousDiscountAmount: 0,
      resultingDiscountAmount: validated.discountAmount,
      deliveryFee: validated.deliveryFee,
      totalAmount,
    });

    return { success: true, orderId };
    
  } catch (error) {
    console.error("Error creating manual order:", error);
    const requestKey = z.string().uuid().safeParse(payload?.idempotencyKey);
    if (requestKey.success) {
      const completed = await db.query.orders.findFirst({ where: and(eq(orders.restaurantId, session.restaurantId), eq(orders.idempotencyKey, requestKey.data)) });
      if (completed) return { success: true, orderId: completed.id, duplicate: true };
    }
    return { success: false, error: error instanceof Error ? error.message : "Failed to create order" };
  }
}

const addItemsSchema = z.object({
  orderId: z.string().min(1).max(12),
  currentVersion: z.number().int().min(1),
  deliveryAddress: z.string().trim().max(1000).optional(),
  deliveryFee: z.number().int().min(0).max(10_000_000).optional(),
  discountAmount: z.number().int().min(0).max(10_000_000).optional(),
  /** New items to append (can be empty if only removing). */
  items: z.array(z.object({
    menuItemId: z.string().refine(value => value.startsWith("deal-") ? z.string().uuid().safeParse(value.slice(5)).success : z.string().uuid().safeParse(value).success, "Invalid menu item."),
    name: z.string().max(150).optional(),
    variantId: z.string().uuid().optional().nullable(),
    quantity: z.number().int().min(1).max(100),
    selectedAddOns: z.array(z.string().uuid()).max(20).refine(ids => new Set(ids).size === ids.length, "An extra can only be selected once.").optional(),
    specialInstructions: z.string().max(500).optional(),
    dealSelections: z.array(z.object({
      slotIndex: z.number().int().min(0).max(30),
      slotId: z.string().uuid().optional(),
      type: z.enum(["fixed_text", "fixed_menu", "variable"]),
      name: z.string().max(150),
      menuItemId: z.string().uuid().optional(),
      variantId: z.string().uuid().optional(),
      variantName: z.string().max(100).optional(),
      quantity: z.number().int().min(1).max(100),
    })).max(30).optional().nullable(),
  })).max(50),
  /** IDs of existing order items being voided with an audit event and total adjustment. */
  removeItemIds: z.array(z.string().uuid()).max(100).optional().default([]),
});

export async function addItemsToExistingOrder(data: z.infer<typeof addItemsSchema>) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const validated = addItemsSchema.parse(data);

    // Must have at least one add or one remove
    if (validated.items.length === 0 && (!validated.removeItemIds || validated.removeItemIds.length === 0)) {
      return { success: false, error: "Nothing to update — provide items to add or remove." };
    }
    if (validated.items.reduce((sum, item) => sum + item.quantity, 0) > 200) throw new Error("An order can contain at most 200 new item units at a time.");
    
    const existingOrderArr = await db.select().from(orders).where(and(eq(orders.id, validated.orderId), eq(orders.restaurantId, session.restaurantId!))).limit(1);
    if (existingOrderArr.length === 0) {
      return { success: false, error: "Order not found" };
    }
    const existingOrder = existingOrderArr[0];
    if (["paid", "collected_by_rider", "refunded"].includes(existingOrder.paymentStatus)) throw new Error("Settled orders are financially locked. Record a separate adjustment before changing their value.");
    
    if (["delivered", "cancelled", "rejected"].includes(existingOrder.status)) throw new Error("Completed or cancelled orders cannot be edited.");
    if (existingOrder.orderType !== "delivery" && validated.deliveryFee !== undefined && validated.deliveryFee !== 0) throw new Error("Only delivery orders can have a delivery fee.");

    // STRICT EDIT LOCK — managers cannot remove items from late-stage orders
    if (session.role === "manager" && ["preparing", "ready_for_pickup", "out_for_delivery", "delivered"].includes(existingOrder.status)) {
      if (validated.removeItemIds && validated.removeItemIds.length > 0) {
        throw new Error("UNAUTHORIZED: Managers cannot remove items from orders that are already preparing or dispatched. You may only add new items.");
      }
    }
    
    // ── Resolve items being REMOVED ───────────────────────────────────────────
    let removedSubtotal = 0;
    const itemsToRemove: string[] = validated.removeItemIds ?? [];
    if (itemsToRemove.length > 0) {
      const rows = await db
        .select({ id: orderItems.id, subtotal: orderItems.subtotal, status: orderItems.status })
        .from(orderItems)
        .where(and(eq(orderItems.orderId, validated.orderId), inArray(orderItems.id, itemsToRemove)));
      if (rows.length !== new Set(itemsToRemove).size) throw new Error("One or more selected items do not belong to this order.");
      if (rows.some((row) => row.status !== "pending")) {
        throw new Error("Items already being prepared cannot be removed. Record a void/correction so the kitchen is notified.");
      }
      removedSubtotal = rows.reduce((s, r) => s + r.subtotal, 0);
    }

    // ── Resolve items being ADDED ─────────────────────────────────────────────
    const menuItemIds = [...new Set(validated.items.flatMap(item => [
      ...(!item.menuItemId.startsWith("deal-") ? [item.menuItemId] : []),
      ...(item.dealSelections ?? []).flatMap(selection => selection.menuItemId ? [selection.menuItemId] : []),
    ]))];
    
    const [dbItems, dbVariants, dbAddOns] = menuItemIds.length > 0
      ? await Promise.all([
          db.query.menuItems.findMany({
            where: and(inArray(menuItems.id, menuItemIds), eq(menuItems.restaurantId, session.restaurantId), eq(menuItems.isAvailable, true)),
            with: { category: true },
          }),
          db.select().from(itemVariants).where(and(inArray(itemVariants.menuItemId, menuItemIds), eq(itemVariants.isAvailable, true))),
          db.select().from(itemAddOns).where(and(inArray(itemAddOns.menuItemId, menuItemIds), eq(itemAddOns.isAvailable, true))),
        ])
      : [[], [], []];

    let newSubtotal = 0;
    const orderItemsToInsert: {
      orderId: string;
      menuItemId: string | null;
      variantId: string | null;
      itemName: string;
      variantName: string | null;
      quantity: number;
      unitPrice: number;
      selectedAddOns: { id: string; name: string; price: number }[] | null;
      specialInstructions: string | null;
      dealSelections: typeof orderItems.$inferInsert.dealSelections;
      subtotal: number;
      status: "pending";
      roundNumber: number;
    }[] = [];

    // Compute next round number from existing items
    const existingItems = await db
      .select({ roundNumber: orderItems.roundNumber })
      .from(orderItems)
      .where(eq(orderItems.orderId, validated.orderId));
    const maxRound = existingItems.length > 0
      ? Math.max(...existingItems.map(i => i.roundNumber ?? 1))
      : 0;
    const newRoundNumber = maxRound + 1;

    const auditResultingSubtotal = existingOrder.subtotal + newSubtotal - removedSubtotal;
    const auditResultingDiscount = validated.discountAmount ?? existingOrder.discountAmount;
    
    // Pre-fetch all deal records up-front to avoid N+1 queries inside the loop
    const dealIdsInOrder = validated.items
      .filter(i => i.menuItemId.startsWith("deal-"))
      .map(i => i.menuItemId.replace("deal-", ""));
    const [dealRecords, dealSlotRecords] = dealIdsInOrder.length > 0 ? await Promise.all([
      db.query.deals.findMany({ where: and(inArray(deals.id, dealIdsInOrder), eq(deals.restaurantId, session.restaurantId), eq(deals.isActive, true), eq(deals.isArchived, false)) }),
      db.select().from(dealSlots).where(inArray(dealSlots.dealId, dealIdsInOrder)),
    ]) : [[], []];
    const dbDealsMap = new Map(dealRecords.map(deal => [deal.id, deal]));
    if (dbDealsMap.size !== new Set(dealIdsInOrder).size) throw new Error("One or more deals are unavailable.");

    for (const item of validated.items) {
      // Deal item — unit price comes straight from the cart
      const isDeal = item.menuItemId.startsWith("deal-");

      let itemPrice = 0;
      let itemName = item.name || item.menuItemId;
      let variantName: string | null = null;

      if (isDeal) {
        const dealId = item.menuItemId.replace("deal-", "");
        const dbDeal = dbDealsMap.get(dealId);
        if (!dbDeal || (dbDeal.validFrom && dbDeal.validFrom > new Date()) || (dbDeal.validUntil && dbDeal.validUntil < new Date())) throw new Error("Deal is unavailable.");
        if ((dbDeal.validFrom && dbDeal.validFrom > new Date()) || (dbDeal.validUntil && dbDeal.validUntil < new Date())) throw new Error("Deal is not currently available.");
        itemName = dbDeal.name;
        itemPrice = dbDeal.dealPrice;
        variantName = "Deal";
      } else {
        const dbItem = dbItems.find(i => i.id === item.menuItemId);
        if (!dbItem) throw new Error(`Menu item ${item.menuItemId} not found`);
        itemName = dbItem.name;
        itemPrice = dbItem.basePrice;

        if (item.variantId) {
          const dbVariant = dbVariants.find(v => v.id === item.variantId && v.menuItemId === item.menuItemId && v.isAvailable);
          if (!dbVariant) throw new Error("Selected menu option is unavailable.");
          itemPrice = dbVariant.price; variantName = dbVariant.name;
        }

        if (item.selectedAddOns && item.selectedAddOns.length > 0) {
          for (const addOnId of item.selectedAddOns) {
            const dbAddOn = dbAddOns.find(a => a.id === addOnId && a.menuItemId === item.menuItemId && a.isAvailable);
            if (!dbAddOn) throw new Error("One or more selected extras are unavailable.");
            itemPrice += dbAddOn.price;
          }
        }
      }

      const selectedAddOnObjects: { id: string; name: string; price: number }[] = [];
      if (!isDeal && item.selectedAddOns && item.selectedAddOns.length > 0) {
        for (const addOnId of item.selectedAddOns) {
          const dbAddOn = dbAddOns.find(a => a.id === addOnId && a.menuItemId === item.menuItemId && a.isAvailable);
          if (!dbAddOn) throw new Error("One or more selected extras are unavailable.");
          selectedAddOnObjects.push({ id: dbAddOn.id, name: dbAddOn.name, price: dbAddOn.price });
        }
      }

      const itemSubtotal = itemPrice * item.quantity;
      if (!Number.isSafeInteger(itemSubtotal) || itemSubtotal < 0 || itemSubtotal > 2_000_000_000 || newSubtotal + itemSubtotal > 2_000_000_000) {
        throw new Error("Order total is above the supported limit.");
      }
      newSubtotal += itemSubtotal;
      
      orderItemsToInsert.push({
        orderId: validated.orderId,
        menuItemId: isDeal ? null : item.menuItemId,
        variantId: isDeal ? null : item.variantId || null,
        itemName,
        variantName,
        quantity: item.quantity,
        unitPrice: itemPrice,
        selectedAddOns: selectedAddOnObjects.length > 0 ? selectedAddOnObjects : null,
        specialInstructions: item.specialInstructions || null,
        dealSelections: isDeal ? validateDealSnapshot(dealSlotRecords.filter(slot => slot.dealId === item.menuItemId.slice(5)), item.dealSelections, dbItems, dbVariants) : null,
        subtotal: itemSubtotal,
        status: "pending" as const,
        roundNumber: newRoundNumber,
      });
    }
    
    await db.transaction(async (tx) => {
      // ── OCC check FIRST — verify version before writing anything ──────────
      const lockedRows = await tx
        .select({ id: orders.id, status: orders.status, paymentStatus: orders.paymentStatus })
        .from(orders)
        .where(and(eq(orders.id, validated.orderId), eq(orders.orderVersion, validated.currentVersion), eq(orders.restaurantId, session.restaurantId!)))
        .for("update");

      if (lockedRows.length === 0) {
        throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      }
      if (["delivered", "cancelled", "rejected"].includes(lockedRows[0].status)) throw new Error("Completed or cancelled orders cannot be edited.");
      if (["paid", "collected_by_rider", "refunded"].includes(lockedRows[0].paymentStatus)) throw new Error("Settled orders are financially locked. Record a separate adjustment before changing their value.");

      // ── Delete removed items ─────────────────────────────────────────────
      if (itemsToRemove.length > 0) {
        const lockedItems = await tx.select({ id: orderItems.id, status: orderItems.status }).from(orderItems)
          .where(and(eq(orderItems.orderId, validated.orderId), inArray(orderItems.id, itemsToRemove))).for("update");
        if (lockedItems.length !== new Set(itemsToRemove).size) throw new Error("One or more selected items do not belong to this order.");
        if (lockedItems.some((item) => item.status !== "pending")) {
          throw new Error("Items already being prepared cannot be removed. Record a void/correction so the kitchen is notified.");
        }
        await tx.delete(orderItems)
          .where(and(
            eq(orderItems.orderId, validated.orderId),
            inArray(orderItems.id, itemsToRemove)
          ));
      }

      // ── Insert new items ──────────────────────────────────────────────────
      if (orderItemsToInsert.length > 0) {
        await tx.insert(orderItems).values(orderItemsToInsert);
      }

      // Appending items never changes the parent order state; kitchen progress remains an explicit action.
      const netDelta = newSubtotal - removedSubtotal;
      const resultingSubtotal = existingOrder.subtotal + netDelta;
      const resultingDiscount = validated.discountAmount ?? existingOrder.discountAmount;
      if (resultingDiscount < 0 || resultingDiscount > resultingSubtotal) throw new Error("Discount cannot exceed the item subtotal.");
      if (session.role === "manager") {
        const maxDiscount = Math.round(resultingSubtotal * (session.permissions.maxDiscountPercentage ?? 0) / 100);
        if (resultingDiscount > maxDiscount) throw new Error("Your discount limit does not allow this change.");
      }

      const updateData: Omit<Partial<typeof orders.$inferInsert>, "subtotal" | "totalAmount" | "orderVersion"> & {
        subtotal: SQL;
        totalAmount?: SQL;
        orderVersion: SQL;
      } = {
        subtotal: sql`${orders.subtotal} + ${netDelta}`,
        orderVersion: sql<number>`${orders.orderVersion} + 1`,
        updatedAt: new Date(),
      };

      if (validated.deliveryAddress !== undefined) updateData.deliveryAddress = validated.deliveryAddress;
      
      let deliveryFeeDelta = 0;
      if (validated.deliveryFee !== undefined && validated.deliveryFee !== existingOrder.deliveryFee) {
        updateData.deliveryFee = validated.deliveryFee;
        deliveryFeeDelta = validated.deliveryFee - existingOrder.deliveryFee;
      }
      
      let discountAmountDelta = 0;
      if (validated.discountAmount !== undefined && validated.discountAmount !== existingOrder.discountAmount) {
        updateData.discountAmount = validated.discountAmount;
        discountAmountDelta = validated.discountAmount - existingOrder.discountAmount;
      }

      const totalAmountDelta = netDelta + deliveryFeeDelta - discountAmountDelta;
      updateData.totalAmount = sql`${orders.totalAmount} + ${totalAmountDelta}`;

      await tx
        .update(orders)
        .set(updateData)
        .where(and(eq(orders.id, validated.orderId), eq(orders.restaurantId, session.restaurantId!)));

    });

    await writeActivityLog("Order Items Updated", "order", validated.orderId, {
      addedCount: orderItemsToInsert.length,
      removedCount: itemsToRemove.length,
      previousDiscountAmount: existingOrder.discountAmount,
      resultingDiscountAmount: auditResultingDiscount,
      discountAmountChanged: auditResultingDiscount !== existingOrder.discountAmount,
      previousSubtotal: existingOrder.subtotal,
      resultingSubtotal: auditResultingSubtotal,
    });

    return { success: true, orderId: validated.orderId };
    
  } catch (error) {
    console.error("Error updating order items:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to update items" };
  }
}

export async function cancelLiveOrder(orderId: string, currentVersion: number, voidReason?: string, isWaste?: boolean) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const reason = z.string().trim().min(1).max(255).safeParse(voidReason ?? "");
  if (!reason.success || (isWaste !== undefined && typeof isWaste !== "boolean")) return { success: false, error: "A valid cancellation reason is required." };
  try {
    await db.transaction(async tx => {
      const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId))).for("update");
      if (!order) throw new Error("Order not found");
      if (order.orderVersion !== currentVersion) throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      if (order.paymentStatus === "paid") throw new Error("Record a refund before cancelling a paid order.");
      if (!canTransitionForFulfillment(order.status, "cancelled", order.orderType)) throw new Error(`This order cannot be cancelled from its current state.`);
      const result = await tx.update(orders).set({ status: "cancelled", updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1`, voidReason: reason.data, isWaste: isWaste ?? false })
        .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId))).returning({ id: orders.id });
      if (!result.length) throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      await tx.insert(orderStatusHistory).values({ orderId, fromStatus: order.status, toStatus: "cancelled", source: "admin", changedBy: session.id });
    });
    await writeActivityLog("Order Cancelled", "order", orderId, { reason: reason.data, isWaste: isWaste ?? false });
    return { success: true };
  } catch (error: unknown) {
    console.error("Error cancelling order:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to cancel order" };
  }
}

export async function updateTableNumber(orderId: string, currentVersion: number, tableNumber: string) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsedTable = z.string().trim().min(1).max(20).safeParse(tableNumber);
  if (!parsedTable.success || !Number.isInteger(currentVersion) || currentVersion < 1) return { success: false, error: "Enter a valid table number." };
  try {
    const result = await db.update(orders)
      .set({ tableNumber: parsedTable.data, updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1` })
      .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId), eq(orders.orderType, "dine_in"), isNull(orders.tableId)))
      .returning();
      
    if (result.length === 0) {
      throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
    }
    await writeActivityLog("Order Table Updated", "order", orderId, { tableNumber: parsedTable.data });
    return { success: true };
  } catch (error) {
    console.error("Error updating table number:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update table number",
    };
  }
}

export async function removeOrderItem(orderId: string, currentVersion: number, itemId: string, reason: string, isWaste: boolean) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsedReason = z.string().trim().min(1).max(255).safeParse(reason);
  if (!parsedReason.success || typeof isWaste !== "boolean") return { success: false, error: "A valid void reason is required." };
  try {
    const existingOrderArr = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId!))).limit(1);
    if (existingOrderArr.length === 0) throw new Error("Order not found");
    const order = existingOrderArr[0];
    if (["paid", "collected_by_rider", "refunded"].includes(order.paymentStatus)) throw new Error("Settled orders are financially locked. Record a separate adjustment before changing their value.");

    // STRICT EDIT LOCK
    if (session.role === "manager" && ["preparing", "ready_for_pickup", "out_for_delivery", "delivered"].includes(order.status)) {
      throw new Error("UNAUTHORIZED: Managers cannot remove items from orders that are already preparing or dispatched.");
    }

    const existingItemArr = await db.select().from(orderItems).where(eq(orderItems.id, itemId)).limit(1);
    if (existingItemArr.length === 0) throw new Error("Item not found");
    const item = existingItemArr[0];

    if (item.orderId !== orderId) throw new Error("Item does not belong to this order");

    await db.transaction(async (tx) => {
      // Delete the item
      await tx.delete(orderItems).where(eq(orderItems.id, itemId));
      
      // Recalculate order totals
      const newSubtotal = Math.max(0, order.subtotal - item.subtotal);
      const newTotalAmount = Math.max(0, newSubtotal + (order.deliveryFee ?? 0) - (order.discountAmount ?? 0));

      const result = await tx.update(orders)
        .set({ 
          subtotal: newSubtotal,
          totalAmount: newTotalAmount,
          updatedAt: new Date(),
          orderVersion: sql<number>`${orders.orderVersion} + 1`
        })
        .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId!)))
        .returning();
        
      if (result.length === 0) {
        throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      }
    });
    
    await writeActivityLog("Order Item Voided", "order", orderId, { itemId, reason: parsedReason.data, isWaste, changedBy: session.id });

    return { success: true };
  } catch (error) {
    console.error("Error removing order item:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to remove item" };
  }
}

export async function rejectLiveOrder(orderId: string, currentVersion: number, reason: string) {
  const session = await requireManagerPermission("orders", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsedReason = z.string().trim().min(1).max(255).safeParse(reason);
  if (!parsedReason.success || !Number.isInteger(currentVersion) || currentVersion < 1) return { success: false, error: "A valid rejection reason is required." };
  try {
    await db.transaction(async tx => {
      const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId))).for("update");
      if (!order) throw new Error("Order not found");
      if (order.orderVersion !== currentVersion) throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      if (order.paymentStatus === "paid") throw new Error("Record a refund before rejecting a paid order.");
      if (order.status !== "pending") throw new Error("Only pending orders can be rejected.");
      const changed = await tx.update(orders).set({ status: "rejected", updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1`, rejectionReason: parsedReason.data })
        .where(and(eq(orders.id, orderId), eq(orders.orderVersion, currentVersion), eq(orders.restaurantId, session.restaurantId))).returning({ id: orders.id });
      if (!changed.length) throw new Error("CONCURRENCY_CONFLICT: This order was modified by another user. Please refresh.");
      await tx.insert(orderStatusHistory).values({ orderId, fromStatus: order.status, toStatus: "rejected", source: "admin", changedBy: session.id });
    });
    await writeActivityLog("Order Rejected", "order", orderId, { reason: parsedReason.data });
    return { success: true };
  } catch (error: unknown) {
    console.error("Error rejecting order:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to reject order" };
  }
}
