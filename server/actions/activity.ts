"use server";

import { db } from "@/database/db";
import { activityLog, users } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { desc, count, eq } from "drizzle-orm";
import { getDatabaseErrorDetails } from "@/lib/db-error";

export type ActivityLogEntry = {
  id: string;
  userId: string | null;
  userName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: unknown | null;
  createdAt: Date | null;
};

export async function getActivityLogs(page: number = 1, limit: number = 20) {
  const session = await getSession();
  if (!session) throw new Error("UNAUTHORIZED: No session.");
  if (session.role !== "admin") {
    throw new Error("UNAUTHORIZED: Insufficient permissions.");
  }

  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    return { success: false, error: "Invalid pagination." };
  }
  if (session.role === "admin" && !session.restaurantId) {
    return { success: false, error: "No restaurant context." };
  }

  try {
    const countQuery = db.select({ count: count() }).from(activityLog)
      .where(eq(activityLog.restaurantId, session.restaurantId));

    const logsQuery = (requestedPage: number) => db
      .select({
        id: activityLog.id,
        userId: activityLog.userId,
        userName: users.name,
        action: activityLog.action,
        targetType: activityLog.targetType,
        targetId: activityLog.targetId,
        metadata: activityLog.metadata,
        createdAt: activityLog.createdAt,
      })
      .from(activityLog)
      .leftJoin(users, eq(activityLog.userId, users.id))
      .where(eq(activityLog.restaurantId, session.restaurantId))
      .orderBy(desc(activityLog.createdAt), desc(activityLog.id))
      .limit(limit)
      .offset((requestedPage - 1) * limit);

    const [[totalCountResult], initialLogs] = await Promise.all([
      countQuery,
      logsQuery(page),
    ]);
    const totalCount = totalCountResult.count;
    const pageCount = Math.ceil(totalCount / limit);
    const currentPage = Math.min(page, Math.max(1, pageCount));
    const logs = page === currentPage ? initialLogs : await logsQuery(currentPage);

    return { 
      success: true, 
      data: {
        logs,
        pagination: {
          total: totalCount,
          pageCount,
          currentPage,
          perPage: limit,
        }
      } 
    };
  } catch (error) {
    if (getDatabaseErrorDetails(error).code === "42703") {
      console.error("Admin tenant-isolation migration is pending; activity log is unavailable.");
      return { success: false, error: "Admin database setup is incomplete. Apply the pending migrations before viewing activity logs." };
    }
    console.error("Failed to fetch activity logs:", error);
    return { success: false, error: "Failed to fetch activity logs." };
  }
}
