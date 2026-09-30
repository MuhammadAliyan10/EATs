"use server";

import { randomUUID } from "node:crypto";
import { requireAdmin, requireRole } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import { deleteImageFromR2, s3Client, R2_BUCKET_NAME } from "@/lib/s3";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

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

export async function discardUnattachedRestaurantProfileImage(input: unknown) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) throw new Error("Unauthorized: No restaurant context");
  const parsed = z.string().url().safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid image URL." };

  const url = parsed.data;
  const publicUrl = process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  if (!publicUrl) return { success: false as const, error: "Image storage is not configured." };

  try {
    const asset = new URL(url);
    const base = new URL(publicUrl);
    const prefix = `${base.pathname.replace(/\/+$/, "")}/tenants/${session.restaurantId}/restaurant/`;
    const fileName = asset.pathname.startsWith(prefix) ? asset.pathname.slice(prefix.length) : "";
    const validOwnedAsset = asset.origin === base.origin
      && !asset.search
      && !asset.hash
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|avif)$/i.test(fileName);
    if (!validOwnedAsset) return { success: false as const, error: "Image does not belong to this restaurant." };
  } catch {
    return { success: false as const, error: "Invalid image URL." };
  }

  const [restaurant] = await db.select({
    logoUrl: restaurants.logoUrl,
    bannerUrl: restaurants.bannerUrl,
    menuImages: restaurants.menuImages,
  }).from(restaurants).where(eq(restaurants.id, session.restaurantId)).limit(1);
  if (!restaurant) return { success: false as const, error: "Restaurant profile not found." };
  if (restaurant.logoUrl === url || restaurant.bannerUrl === url || restaurant.menuImages.includes(url)) {
    return { success: false as const, error: "This image is already in use." };
  }

  await deleteImageFromR2(url);
  return { success: true as const };
}
