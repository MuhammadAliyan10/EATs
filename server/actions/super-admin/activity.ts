"use server";

import { count, desc, gte, inArray } from "drizzle-orm";
import { subDays } from "date-fns";
import { z } from "zod";
import { db } from "@/database/db";
import { activityLog, platformAdmins, restaurants } from "@/database/schema";
import { getSession } from "@/lib/auth/session";

const activityQuerySchema = z.object({
  days: z.union([z.literal(1), z.literal(7), z.literal(30), z.literal(90)]).default(7),
  page: z.number().int().min(1).max(100_000).default(1),
  pageSize: z.number().int().min(1).max(50).default(30),
});

type LogMetadata = Record<string, unknown>;
function objectMetadata(value: unknown): LogMetadata {
  return value && typeof value === "object" && !Array.isArray(value) ? value as LogMetadata : {};
}

export async function getActivityFeed(input: { days?: number; page?: number; pageSize?: number } = {}) {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required");
  const { days, page, pageSize } = activityQuerySchema.parse(input);
  const since = subDays(new Date(), days);
  const where = gte(activityLog.createdAt, since);
  const offset = (page - 1) * pageSize;
  const [logs, totalRows] = await Promise.all([
    db.query.activityLog.findMany({
      where,
      orderBy: [desc(activityLog.createdAt), desc(activityLog.id)],
      limit: pageSize,
      offset,
      with: { user: { columns: { name: true, role: true, restaurantId: true } } },
    }),
    db.select({ total: count() }).from(activityLog).where(where),
  ]);

  const metadataByLog = new Map(logs.map((log) => [log.id, objectMetadata(log.metadata)]));
  const platformActorIds = [...new Set(logs.map((log) => metadataByLog.get(log.id)?.actorPlatformAdminId).filter((id): id is string => typeof id === "string"))];
  const restaurantIds = [...new Set(logs.flatMap((log) => {
    const id = metadataByLog.get(log.id)?.restaurantId;
    return [log.user?.restaurantId, typeof id === "string" ? id : null].filter((value): value is string => typeof value === "string");
  }))];
  const [actors, tenantRows] = await Promise.all([
    platformActorIds.length ? db.select({ id: platformAdmins.id, name: platformAdmins.name }).from(platformAdmins).where(inArray(platformAdmins.id, platformActorIds)) : Promise.resolve([]),
    restaurantIds.length ? db.select({ id: restaurants.id, name: restaurants.name }).from(restaurants).where(inArray(restaurants.id, restaurantIds)) : Promise.resolve([]),
  ]);
  const actorNames = new Map(actors.map((actor) => [actor.id, actor.name]));
  const restaurantNames = new Map(tenantRows.map((restaurant) => [restaurant.id, restaurant.name]));

  return {
    logs: logs.map((log) => {
      const metadata = metadataByLog.get(log.id) ?? {};
      const actorId = metadata.actorPlatformAdminId;
      const restaurantId = log.user?.restaurantId ?? (typeof metadata.restaurantId === "string" ? metadata.restaurantId : null);
      const platformActorName = typeof actorId === "string" ? actorNames.get(actorId) : undefined;
      return {
        id: log.id,
        action: log.action,
        targetType: log.targetType,
        targetId: log.targetId,
        metadata: log.metadata,
        createdAt: log.createdAt,
        userName: platformActorName ?? log.user?.name ?? "System",
        userRole: platformActorName ? "platform admin" : log.user?.role ?? "system",
        restaurantName: restaurantId ? restaurantNames.get(restaurantId) ?? "Unknown" : "Platform",
      };
    }),
    total: totalRows[0]?.total ?? 0,
    page,
    pageSize,
  };
}
