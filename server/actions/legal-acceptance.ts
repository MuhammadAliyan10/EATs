"use server";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/database/db";
import { legalAcceptances, users } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { getPublishedAcceptanceKeys, recordPublishedLegalAcceptances } from "@/lib/legal/acceptance";
import { legalDocumentByKey } from "@/lib/legal/documents";

export async function acceptRestaurantPartnerTerms() {
  const session = await getSession();
  if (!session || session.role !== "admin" || !session.restaurantId) return { success: false as const, error: "Only a restaurant administrator can accept partner terms." };
  const keys = getPublishedAcceptanceKeys("restaurant_admin");
  if (!keys.includes("restaurant-terms")) return { success: false as const, error: "Restaurant Partner Terms are not published yet." };
  try {
    await db.transaction(async (tx) => {
      await recordPublishedLegalAcceptances(tx, {
        keys: ["restaurant-terms"],
        context: "restaurant_admin",
        action: "accepted",
        subjectId: `restaurant:${session.restaurantId}:user:${session.id}`,
        restaurantId: session.restaurantId,
        acceptedByUserId: session.id,
      });
    });
    return { success: true as const };
  } catch {
    return { success: false as const, error: "The acceptance could not be saved. Try again." };
  }
}

export async function getRestaurantPartnerTermsAcceptance(restaurantId: string) {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.restaurantId !== restaurantId) return null;
  const keys = getPublishedAcceptanceKeys("restaurant_admin");
  if (!keys.includes("restaurant-terms")) return { published: false as const, acceptance: null };
  const [acceptance] = await db.select({
    version: legalAcceptances.documentVersion,
    acceptedAt: legalAcceptances.acceptedAt,
    acceptedBy: users.name,
  }).from(legalAcceptances)
    .leftJoin(users, eq(users.id, legalAcceptances.acceptedByUserId))
    .where(and(
      eq(legalAcceptances.restaurantId, restaurantId),
      eq(legalAcceptances.documentKey, "restaurant-terms"),
      eq(legalAcceptances.action, "accepted"),
      eq(legalAcceptances.context, "restaurant_admin"),
    ))
    .orderBy(desc(legalAcceptances.acceptedAt)).limit(1);
  return { published: true as const, acceptance: acceptance ? { ...acceptance, acceptedBy: acceptance.acceptedBy ?? "Former staff account" } : null };
}

export async function getSuperAdminRestaurantPartnerTermsAcceptance(restaurantId: string) {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(restaurantId)) throw new Error("Invalid restaurant.");
  const document = legalDocumentByKey["restaurant-terms"];
  if (!document || !getPublishedAcceptanceKeys("restaurant_admin").includes("restaurant-terms")) {
    return { published: false as const, version: document?.version ?? "unavailable", acceptance: null };
  }
  const [acceptance] = await db.select({
    version: legalAcceptances.documentVersion,
    acceptedAt: legalAcceptances.acceptedAt,
    acceptedBy: users.name,
  }).from(legalAcceptances)
    .leftJoin(users, eq(users.id, legalAcceptances.acceptedByUserId))
    .where(and(
      eq(legalAcceptances.restaurantId, restaurantId),
      eq(legalAcceptances.documentKey, "restaurant-terms"),
      eq(legalAcceptances.documentVersion, document.version),
      eq(legalAcceptances.context, "restaurant_admin"),
      eq(legalAcceptances.action, "accepted"),
    ))
    .orderBy(desc(legalAcceptances.acceptedAt)).limit(1);
  return { published: true as const, version: document.version, acceptance: acceptance ? { ...acceptance, acceptedBy: acceptance.acceptedBy ?? "Former staff account" } : null };
}
