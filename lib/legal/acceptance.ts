import "server-only";

import { createHash } from "node:crypto";
import { db } from "@/database/db";
import { legalAcceptances } from "@/database/schema";
import { legalDocumentByKey, type LegalDocument } from "@/lib/legal/documents";

export type LegalAcceptanceContext = "customer_signup" | "checkout" | "restaurant_admin";
export type LegalAcceptanceAction = "accepted" | "acknowledged";
export type AcceptanceKey = "consumer-terms" | "privacy" | "refunds" | "restaurant-terms";

export function isDocumentPublishable(document: LegalDocument | undefined): document is LegalDocument {
  return Boolean(document && document.status === "published" && document.effectiveDate);
}

export function getPublishedAcceptanceKeys(context: LegalAcceptanceContext): AcceptanceKey[] {
  const keys: AcceptanceKey[] = context === "checkout"
    ? ["consumer-terms", "refunds", "privacy"]
    : context === "customer_signup"
      ? ["consumer-terms", "privacy"]
      : ["restaurant-terms"];
  return keys.filter((key) => isDocumentPublishable(legalDocumentByKey[key]));
}

export function legalDocumentHash(document: LegalDocument): string {
  const canonical = JSON.stringify({
    key: document.key,
    version: document.version,
    title: document.title,
    effectiveDate: document.effectiveDate,
    sections: document.sections,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Server-only insertion; document keys, version, hash, timestamps, and principal IDs come from trusted code/session. */
export async function recordPublishedLegalAcceptances(tx: DbTx, input: {
  keys: AcceptanceKey[];
  context: LegalAcceptanceContext;
  action: LegalAcceptanceAction;
  subjectId: string;
  customerAccountId?: string | null;
  orderId?: string | null;
  restaurantId?: string | null;
  acceptedByUserId?: string | null;
}) {
  const rows = input.keys.flatMap((key) => {
    const document = legalDocumentByKey[key];
    if (!isDocumentPublishable(document)) return [];
    const contextFields = input.context === "customer_signup"
      ? { customerAccountId: input.customerAccountId ?? null, orderId: null, restaurantId: null, acceptedByUserId: null }
      : input.context === "checkout"
        ? { customerAccountId: input.customerAccountId ?? null, orderId: input.orderId ?? null, restaurantId: null, acceptedByUserId: null }
        : { customerAccountId: null, orderId: null, restaurantId: input.restaurantId ?? null, acceptedByUserId: input.acceptedByUserId ?? null };
    return [{
      documentKey: document.key,
      documentVersion: document.version,
      contentHash: legalDocumentHash(document),
      action: input.action,
      context: input.context,
      subjectId: input.subjectId,
      ...contextFields,
    }];
  });
  if (rows.length) await tx.insert(legalAcceptances).values(rows).onConflictDoNothing();
}
