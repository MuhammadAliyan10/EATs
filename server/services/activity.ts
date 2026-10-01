import { db } from "@/database/db";
import { activityLog } from "@/database/schema";
import { getSession } from "@/lib/auth/session";

export async function writeActivityLog(
  action: string,
  targetType?: string,
  targetId?: string,
  metadata?: unknown,
): Promise<void> {
  try {
    const session = await getSession();
    if (!session || session.role === "customer" || session.role === "super-admin") return;
    await db.insert(activityLog).values({
      userId: session.id,
      restaurantId: session.restaurantId,
      action: action.slice(0, 150),
      targetType: targetType?.slice(0, 100) ?? null,
      targetId: targetId?.slice(0, 100) ?? null,
      metadata: metadata ?? null,
    });
  } catch (error) {
    console.error("Failed to log activity:", error);
  }
}
