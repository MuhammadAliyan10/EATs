"use server";

import { asc, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { orderStatusEnum, orderStatusHistory, orders } from "@/database/schema";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";

const trackingTokenSchema = z.string().uuid();
const trackingTokenListSchema = z.array(trackingTokenSchema).min(1).max(10);
const TRACKING_REQUEST_LIMIT = 300;

export type PublicTrackingStatus = (typeof orderStatusEnum.enumValues)[number];
export type PublicTrackingOrderType = "delivery" | "pickup" | "dine_in";

export interface PublicTrackingOrder {
  trackingToken: string;
  orderNumber: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  createdAt: string;
  orderType: PublicTrackingOrderType;
  status: PublicTrackingStatus;
  estimatedReadyAt: string | null;
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  totalAmount: number;
  items: { name: string; variantName: string | null; quantity: number; subtotal: number }[];
  statusHistory: { fromStatus: string | null; toStatus: string; createdAt: string }[];
}

type TrackingErrorCode = "not_found" | "rate_limited" | "unavailable";
type TrackingResult = { success: true; data: PublicTrackingOrder } | { success: false; code: TrackingErrorCode; error: string };

async function loadTrackingOrders(tokens: string[]): Promise<PublicTrackingOrder[]> {
  const rows = await db.query.orders.findMany({
      where: inArray(orders.trackingToken, tokens),
      columns: {
        id: true,
        trackingToken: true,
        orderType: true,
        status: true,
        estimatedReadyAt: true,
        subtotal: true,
        deliveryFee: true,
        discountAmount: true,
        totalAmount: true,
        createdAt: true,
      },
      with: {
        restaurant: { columns: { name: true, slug: true, citySlug: true } },
        items: {
          columns: { itemName: true, variantName: true, quantity: true, subtotal: true },
        },
      },
    });
  if (!rows.length) return [];
  const orderIds = rows.map((order) => order.id);
  const history = await db.select({
      orderId: orderStatusHistory.orderId,
      fromStatus: orderStatusHistory.fromStatus,
      toStatus: orderStatusHistory.toStatus,
      createdAt: orderStatusHistory.createdAt,
    }).from(orderStatusHistory)
      .where(inArray(orderStatusHistory.orderId, orderIds))
      .orderBy(asc(orderStatusHistory.createdAt), asc(orderStatusHistory.id))
      .limit(Math.min(orderIds.length * 30, 300));
  const historyByOrderId = new Map<string, PublicTrackingOrder["statusHistory"]>();
  for (const entry of history) {
    const entries = historyByOrderId.get(entry.orderId) ?? [];
    entries.push({ fromStatus: entry.fromStatus, toStatus: entry.toStatus, createdAt: entry.createdAt.toISOString() });
    historyByOrderId.set(entry.orderId, entries);
  }

  return rows.flatMap((order) => order.createdAt ? [{
        trackingToken: order.trackingToken,
        orderNumber: order.id,
        restaurantName: order.restaurant.name,
        restaurantSlug: order.restaurant.slug,
        citySlug: order.restaurant.citySlug,
        createdAt: order.createdAt.toISOString(),
        orderType: order.orderType,
        status: order.status,
        estimatedReadyAt: order.estimatedReadyAt?.toISOString() ?? null,
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        discountAmount: order.discountAmount,
        totalAmount: order.totalAmount,
        items: order.items.map((item) => ({
          name: item.itemName,
          variantName: item.variantName,
          quantity: item.quantity,
          subtotal: item.subtotal,
        })),
        statusHistory: historyByOrderId.get(order.id) ?? [],
      }] : []);
}

/** Public tracking is authorized by the opaque token only. Order numbers are never credentials. */
export async function getOrderTrackingStatus(rawToken: unknown): Promise<TrackingResult> {
  const parsedToken = trackingTokenSchema.safeParse(rawToken);
  if (!parsedToken.success) return { success: false, code: "not_found", error: "We could not find that order." };
  try {
    if (!(await consumePublicAttempt("tracking", TRACKING_REQUEST_LIMIT))) return { success: false, code: "rate_limited", error: "Too many tracking requests. Please try again later." };
    const [data] = await loadTrackingOrders([parsedToken.data]);
    return data ? { success: true, data } : { success: false, code: "not_found", error: "We could not find that order." };
  } catch (error) {
    console.error("Order tracking lookup failed.", error);
    return { success: false, code: "unavailable", error: "We could not load this order right now. Please try again." };
  }
}

export async function getRecentOrderTrackingStatuses(rawTokens: unknown): Promise<{
  success: true;
  data: PublicTrackingOrder[];
} | { success: false; error: string }> {
  const parsedTokens = trackingTokenListSchema.safeParse(rawTokens);
  if (!parsedTokens.success) return { success: false, error: "We could not load recent orders." };
  const tokens = [...new Set(parsedTokens.data)];
  if (!tokens.length) return { success: true, data: [] };

  try {
    if (!(await consumePublicAttempt("tracking", TRACKING_REQUEST_LIMIT))) return { success: false, error: "Too many tracking requests. Please try again later." };
    return { success: true, data: await loadTrackingOrders(tokens) };
  } catch (error) {
    console.error("Recent order tracking lookup failed.", error);
    return { success: false, error: "We could not load recent orders." };
  }
}
