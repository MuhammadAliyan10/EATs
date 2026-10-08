"use server";

import { count, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import { reviewModerationActions, reviewModerationStates, reviewReports } from "@/database/reputation-schema";
import { activityLog, menuItems, reviews, restaurants, users } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { consumeAdminAttempt } from "@/lib/auth/rate-limit";

const PAGE_SIZE = 25;

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized");
  return session;
}

function displayCustomerName(raw: string) {
  const parts = raw.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  return parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0] || "Customer";
}

export async function getReviewReports(pageInput = 1) {
  await requireSuperAdmin();
  const page = z.number().int().min(1).max(100_000).parse(pageInput);
  const [rows, totalRows] = await Promise.all([
    db.select({
      id: reviewReports.id,
      reviewId: reviews.id,
      reportReason: reviewReports.reason,
      details: reviewReports.details,
      status: reviewReports.status,
      reportedAt: reviewReports.createdAt,
      reporterName: users.name,
      restaurantName: restaurants.name,
      itemName: menuItems.name,
      customerName: reviews.customerName,
      rating: reviews.rating,
      comment: reviews.comment,
    }).from(reviewReports)
      .innerJoin(reviews, eq(reviews.id, reviewReports.reviewId))
      .innerJoin(menuItems, eq(menuItems.id, reviews.menuItemId))
      .innerJoin(restaurants, eq(restaurants.id, reviewReports.restaurantId))
      .innerJoin(users, eq(users.id, reviewReports.reportedByUserId))
      .orderBy(desc(reviewReports.createdAt), desc(reviewReports.id))
      .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(reviewReports),
  ]);
  return {
    rows: rows.map((row) => ({ ...row, customerName: displayCustomerName(row.customerName), reportedAt: row.reportedAt.toISOString() })),
    total: totalRows[0]?.total ?? 0,
    page,
    pageSize: PAGE_SIZE,
  };
}

const moderationInput = z.object({
  reportId: z.string().uuid(),
  action: z.enum(["flagged", "hidden", "restored", "dismissed"]),
  reason: z.string().trim().min(5).max(500),
}).strict();

export async function moderateReportedReview(input: unknown) {
  const actor = await requireSuperAdmin();
  const parsed = moderationInput.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Enter a moderation reason between 5 and 500 characters." };
  if (!await consumeAdminAttempt("reviews", "platform", actor.id, 60)) return { success: false as const, error: "Too many moderation actions. Try again later." };

  await db.transaction(async (tx) => {
    const [report] = await tx.select({ id: reviewReports.id, reviewId: reviewReports.reviewId, status: reviewReports.status })
      .from(reviewReports).where(eq(reviewReports.id, parsed.data.reportId)).for("update");
    if (!report) throw new Error("Review report not found.");
    const [review] = await tx.select({ id: reviews.id }).from(reviews).where(eq(reviews.id, report.reviewId)).for("update");
    if (!review) throw new Error("The review no longer exists.");

    if (parsed.data.action === "dismissed") {
      await tx.update(reviewReports).set({ status: "dismissed", updatedAt: new Date() }).where(eq(reviewReports.id, report.id));
    } else {
      const visibility = parsed.data.action === "hidden" ? "hidden" : parsed.data.action === "flagged" ? "flagged" : "visible";
      await tx.insert(reviewModerationStates).values({
        reviewId: review.id,
        visibility,
        reason: parsed.data.reason,
        actorPlatformAdminId: actor.id,
        updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: reviewModerationStates.reviewId,
        set: { visibility, reason: parsed.data.reason, actorPlatformAdminId: actor.id, updatedAt: new Date() },
      });
      await tx.update(reviewReports).set({ status: "resolved", updatedAt: new Date() }).where(eq(reviewReports.id, report.id));
    }
    await tx.insert(reviewModerationActions).values({
      reviewId: review.id,
      reportId: report.id,
      action: parsed.data.action,
      reason: parsed.data.reason,
      actorPlatformAdminId: actor.id,
    });
    await tx.insert(activityLog).values({
      userId: null,
      action: `platform.review.${parsed.data.action}`,
      targetType: "review",
      targetId: review.id,
      metadata: { actorPlatformAdminId: actor.id, reportId: report.id, reason: parsed.data.reason },
    });
  });

  revalidatePath("/super-admin/reviews");
  revalidatePath("/");
  revalidatePath("/[citySlug]", "page");
  return { success: true as const };
}
