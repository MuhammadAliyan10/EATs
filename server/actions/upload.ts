"use server";

import { randomUUID } from "node:crypto";
import { requireAdmin, requireRole } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import { s3Client, R2_BUCKET_NAME } from "@/lib/s3";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export async function getPresignedUploadUrl(
  fileName: string,
  contentType: string,
  fileSize: number,
  purpose: "menu" | "deal" | "restaurant" | "profile" = "menu",
) {
  if (!["menu", "deal", "restaurant", "profile"].includes(purpose)) throw new Error("Invalid upload purpose.");
  const session = purpose === "menu" || purpose === "deal"
    ? await (async () => {
        const current = await requireAdmin();
        if (current.role === "manager" && !hasPermission(current, "menu", "create") && !hasPermission(current, "menu", "update")) {
          throw new Error("Unauthorized: Menu permission required.");
        }
        return current;
      })()
    : purpose === "restaurant"
      ? await requireRole(["admin"])
      : await requireRole(["admin", "manager", "kitchen", "waiter", "rider"]);
  if (!session.restaurantId) throw new Error("Unauthorized: No restaurant context");

  // ContentLength is included in the signed PutObject request, so storage
  // rejects an upload whose actual byte count differs from this validated size.
  if (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > 1024 * 1024) {
    throw new Error("File size exceeds 1MB limit");
  }

  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/avif": "avif",
  };
  const extension = extensions[contentType];
  if (!extension) {
    throw new Error("Invalid file type. Only JPEG, PNG, WEBP, and AVIF are allowed.");
  }

  void fileName; // The user-provided filename is deliberately not used in storage keys.
  const key = purpose === "profile"
    ? `tenants/${session.restaurantId}/profiles/${session.id}/${randomUUID()}.${extension}`
    : `tenants/${session.restaurantId}/${purpose === "deal" ? "deals" : purpose}/${randomUUID()}.${extension}`;

  const command = new PutObjectCommand({
    Bucket: R2_BUCKET_NAME!,
    Key: key,
    ContentType: contentType,
    ContentLength: fileSize,
  });

  const presignedUrl = await getSignedUrl(s3Client, command, { expiresIn: 60 });
  const publicUrlBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (!publicUrlBase) throw new Error("R2 public URL is not configured.");
  const publicUrl = `${publicUrlBase}/${key}`;

  return { presignedUrl, publicUrl };
}
