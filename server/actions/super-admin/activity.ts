"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { activityLog, users, restaurants } from "@/database/schema";
import { desc, gte, eq } from "drizzle-orm";
import { subDays } from "date-fns";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    throw new Error("Unauthorized: God Mode Required");
  }
}

export async function getActivityFeed(opts: { days?: number; page?: number; pageSize?: number } = {}) {
  await checkGodMode();

  const { days = 7, page = 1, pageSize = 30 } = opts;
  const since = subDays(new Date(), days);

  const logs = await db.query.activityLog.findMany({
    where: gte(activityLog.createdAt, since),
    orderBy: [desc(activityLog.createdAt)],
    with: { user: { columns: { name: true, role: true, restaurantId: true } } },
  });

  const allRestaurants = await db.query.restaurants.findMany({
    columns: { id: true, name: true },
  });
  const restaurantMap = new Map(allRestaurants.map(r => [r.id, r.name]));

  const enriched = logs.map(log => ({
    id:             log.id,
    action:         log.action,
    targetType:     log.targetType,
    targetId:       log.targetId,
    metadata:       log.metadata,
    createdAt:      log.createdAt,
    userName:       log.user?.name ?? "System",
    userRole:       log.user?.role ?? "system",
    restaurantName: log.user?.restaurantId ? (restaurantMap.get(log.user.restaurantId) ?? "Unknown") : "Platform",
  }));

  const total = enriched.length;
  const paginated = enriched.slice((page - 1) * pageSize, page * pageSize);

  return { logs: paginated, total, page, pageSize };
}
