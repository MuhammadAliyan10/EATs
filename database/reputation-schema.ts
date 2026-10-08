import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { platformAdmins, restaurants, reviews, users } from "./schema";

export const reviewModerationVisibilityEnum = pgEnum("review_moderation_visibility", ["visible", "flagged", "hidden"]);
export const reviewReportReasonEnum = pgEnum("review_report_reason", ["privacy", "harassment", "irrelevant", "suspected_fraud", "other"]);
export const reviewReportStatusEnum = pgEnum("review_report_status", ["open", "resolved", "dismissed"]);
export const reviewModerationActionEnum = pgEnum("review_moderation_action", ["flagged", "hidden", "restored", "dismissed"]);

export const reviewModerationStates = pgTable("review_moderation_states", {
  reviewId: uuid("review_id").primaryKey().references(() => reviews.id, { onDelete: "cascade" }),
  visibility: reviewModerationVisibilityEnum("visibility").default("visible").notNull(),
  reason: varchar("reason", { length: 500 }).notNull(),
  actorPlatformAdminId: uuid("actor_platform_admin_id").references(() => platformAdmins.id, { onDelete: "restrict" }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ visibilityIdx: index("review_moderation_states_visibility_idx").on(table.visibility, table.updatedAt) }));

export const reviewReports = pgTable("review_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  reviewId: uuid("review_id").references(() => reviews.id, { onDelete: "cascade" }).notNull(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }).notNull(),
  reportedByUserId: uuid("reported_by_user_id").references(() => users.id, { onDelete: "restrict" }).notNull(),
  reason: reviewReportReasonEnum("reason").notNull(),
  details: text("details"),
  status: reviewReportStatusEnum("status").default("open").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  reporterReviewUnique: uniqueIndex("review_reports_review_reporter_uq").on(table.reviewId, table.reportedByUserId),
  queueIdx: index("review_reports_queue_idx").on(table.status, table.createdAt),
  tenantIdx: index("review_reports_tenant_idx").on(table.restaurantId, table.createdAt),
}));

export const reviewModerationActions = pgTable("review_moderation_actions", {
  id: uuid("id").defaultRandom().primaryKey(),
  reviewId: uuid("review_id").references(() => reviews.id, { onDelete: "cascade" }).notNull(),
  reportId: uuid("report_id").references(() => reviewReports.id, { onDelete: "set null" }),
  action: reviewModerationActionEnum("action").notNull(),
  reason: varchar("reason", { length: 500 }).notNull(),
  actorPlatformAdminId: uuid("actor_platform_admin_id").references(() => platformAdmins.id, { onDelete: "restrict" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ reviewCreatedIdx: index("review_moderation_actions_review_created_idx").on(table.reviewId, table.createdAt) }));
