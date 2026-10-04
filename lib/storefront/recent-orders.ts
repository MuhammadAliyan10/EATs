import { z } from "zod";

const STORAGE_KEY = "eats_recent_orders";
const STORAGE_VERSION = 1 as const;
export const MAX_RECENT_ORDERS = 3;
export const RECENT_ORDER_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

const recentOrderSchema = z.object({
  trackingToken: z.string().uuid(),
  orderNumber: z.string().trim().min(1).max(12),
  restaurantName: z.string().trim().min(1).max(160),
  restaurantSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160),
  citySlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
  createdAt: z.string().datetime(),
});

const storedOrdersSchema = z.object({
  version: z.literal(STORAGE_VERSION),
  orders: z.array(recentOrderSchema).max(100),
});

export type RecentOrder = z.infer<typeof recentOrderSchema>;

function getBrowserStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function save(storage: Storage, orders: RecentOrder[]): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, orders }));
  } catch {
    // Browser storage may be disabled or full; order placement and tracking still work.
  }
}

function readValidOrders(storage: Storage): RecentOrder[] {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try { storage.removeItem(STORAGE_KEY); } catch { /* ignore unavailable storage */ }
    return [];
  }

  const validated = storedOrdersSchema.safeParse(parsed);
  if (!validated.success) {
    try { storage.removeItem(STORAGE_KEY); } catch { /* ignore unavailable storage */ }
    return [];
  }

  const cutoff = Date.now() - RECENT_ORDER_RETENTION_MS;
  const unique = new Map<string, RecentOrder>();
  for (const order of validated.data.orders) {
    const createdAt = Date.parse(order.createdAt);
    if (!Number.isFinite(createdAt) || createdAt < cutoff || createdAt > Date.now() + 5 * 60_000) continue;
    if (!unique.has(order.trackingToken)) unique.set(order.trackingToken, order);
  }
  const orders = [...unique.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, MAX_RECENT_ORDERS);
  if (orders.length !== validated.data.orders.length) save(storage, orders);
  return orders;
}

export function listRecentOrders(storageInput?: Storage): RecentOrder[] {
  const storage = getBrowserStorage(storageInput);
  return storage ? readValidOrders(storage) : [];
}

export function addRecentOrder(entry: RecentOrder, storageInput?: Storage): RecentOrder[] {
  const parsed = recentOrderSchema.safeParse(entry);
  const storage = getBrowserStorage(storageInput);
  if (!parsed.success || !storage) return [];
  const orders = [parsed.data, ...readValidOrders(storage).filter((order) => order.trackingToken !== parsed.data.trackingToken)]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_RECENT_ORDERS);
  save(storage, orders);
  return orders;
}

export function removeRecentOrder(trackingToken: string, storageInput?: Storage): RecentOrder[] {
  const storage = getBrowserStorage(storageInput);
  if (!storage) return [];
  const orders = readValidOrders(storage).filter((order) => order.trackingToken !== trackingToken);
  save(storage, orders);
  return orders;
}

export function parseTrackingCredential(value: string): string | null {
  const trimmed = value.trim();
  const direct = z.string().uuid().safeParse(trimmed);
  if (direct.success) return direct.data;

  try {
    const parsedUrl = new URL(trimmed, typeof window === "undefined" ? "https://tracking.invalid" : window.location.origin);
    const segments = parsedUrl.pathname.split("/").filter(Boolean);
    const token = segments.length === 3 && segments[1] === "track" ? segments[2] : "";
    const tokenResult = z.string().uuid().safeParse(token);
    return parsedUrl.origin === (typeof window === "undefined" ? "https://tracking.invalid" : window.location.origin) && tokenResult.success
      ? tokenResult.data
      : null;
  } catch {
    return null;
  }
}

export function parseTrackingRoute(value: string): { trackingToken: string; citySlug: string | null } | null {
  const token = parseTrackingCredential(value);
  if (!token) return null;
  const trimmed = value.trim();
  if (z.string().uuid().safeParse(trimmed).success) return { trackingToken: token, citySlug: null };
  try {
    const parsedUrl = new URL(trimmed, typeof window === "undefined" ? "https://tracking.invalid" : window.location.origin);
    const segments = parsedUrl.pathname.split("/").filter(Boolean);
    return { trackingToken: token, citySlug: segments[0] ?? null };
  } catch {
    return null;
  }
}
