"use server";

import { randomUUID } from "node:crypto";
import { getSession, requireAdmin, requireRole } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import { deleteTenantAsset, s3Client, R2_BUCKET_NAME } from "@/lib/s3";
import { getVerifiedTenantAssetKey } from "@/lib/storage/tenant-assets";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { consumeAdminAttempt } from "@/lib/auth/rate-limit";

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
  if (!(await consumeAdminAttempt("upload", session.restaurantId, session.id, 100))) {
    throw new Error("Upload request limit reached. Try again later.");
  }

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

/** Super Admin image upload is explicitly scoped to an existing tenant. */
export async function getSuperAdminRestaurantImageUploadUrl(restaurantId: string, fileName: string, contentType: string, fileSize: number) {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required.");
  const tenantId = z.string().uuid().parse(restaurantId);
  const exists = await db.query.restaurants.findFirst({ where: eq(restaurants.id, tenantId), columns: { id: true } });
  if (!exists) throw new Error("Restaurant not found.");
  if (!(await consumeAdminAttempt("upload", tenantId, session.id, 100))) throw new Error("Upload request limit reached. Try again later.");
  if (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > 1024 * 1024) throw new Error("Image must be 1 MB or smaller.");
  const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
  const extension = extensions[contentType];
  if (!extension) throw new Error("Only JPEG, PNG, WEBP, and AVIF images are allowed.");
  void fileName;
  const key = `tenants/${tenantId}/restaurant/${randomUUID()}.${extension}`;
  const command = new PutObjectCommand({ Bucket: R2_BUCKET_NAME!, Key: key, ContentType: contentType, ContentLength: fileSize });
  const presignedUrl = await getSignedUrl(s3Client, command, { expiresIn: 60 });
  const publicUrlBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (!publicUrlBase) throw new Error("R2 public URL is not configured.");
  return { presignedUrl, publicUrl: `${publicUrlBase}/${key}` };
}

/** Platform-only campaign artwork upload; original filenames are never used as keys. */
export async function getMarketplaceImageUploadUrl(fileName: string, contentType: string, fileSize: number) {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required.");
  if (!(await consumeAdminAttempt("upload", session.id, session.id, 50))) throw new Error("Upload request limit reached. Try again later.");
  if (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > 5 * 1024 * 1024) throw new Error("Marketplace images must be 5 MB or smaller.");
  const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
  const extension = extensions[contentType];
  if (!extension) throw new Error("Only JPEG, PNG, WebP, and AVIF images are allowed.");
  void fileName;
  const key = `marketplace/${session.id}/${randomUUID()}.${extension}`;
  const command = new PutObjectCommand({ Bucket: R2_BUCKET_NAME!, Key: key, ContentType: contentType, ContentLength: fileSize });
  const presignedUrl = await getSignedUrl(s3Client, command, { expiresIn: 60 });
  const publicUrlBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (!publicUrlBase) throw new Error("R2 public URL is not configured.");
  return { presignedUrl, publicUrl: `${publicUrlBase}/${key}` };
}

export async function discardUnattachedRestaurantProfileImage(input: unknown) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) throw new Error("Unauthorized: No restaurant context");
  const parsed = z.string().url().safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid image URL." };

  const url = parsed.data;
  const key = getVerifiedTenantAssetKey(url, session.restaurantId);
  if (!key || !key.startsWith(`tenants/${session.restaurantId}/restaurant/`)) {
    return { success: false as const, error: "Image does not belong to this restaurant." };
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

  await deleteTenantAsset({ restaurantId: session.restaurantId, key });
  return { success: true as const };
}
