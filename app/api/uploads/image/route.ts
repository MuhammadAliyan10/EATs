import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { getSession, requireAdmin, requireRole } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import { consumeAdminAttemptDecision, RateLimitUnavailableError } from "@/lib/auth/rate-limit";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { R2_BUCKET_NAME, s3Client } from "@/lib/s3";

export const runtime = "nodejs";

const ONE_MIB = 1024 * 1024;
const MAX_MARKETPLACE_IMAGE_BYTES = 4 * ONE_MIB;
const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};
const STAFF_UPLOAD_ROLES = ["admin", "manager", "kitchen", "waiter", "rider"] as const;
type UploadPurpose = "menu" | "deal" | "restaurant" | "profile" | "super-admin-restaurant" | "marketplace";

class ImageTooLargeError extends Error {}

async function readImageBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ImageTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const image = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    image.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return image;
}

function jsonError(error: string, status: number, headers?: HeadersInit) {
  return NextResponse.json({ error }, { status, headers });
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).host !== new URL(request.url).host) {
      return jsonError("Upload request must come from this Eats site.", 403);
    }

    const purpose = request.headers.get("x-upload-purpose") as UploadPurpose | null;
    if (!purpose || !["menu", "deal", "restaurant", "profile", "super-admin-restaurant", "marketplace"].includes(purpose)) {
      return jsonError("Choose a valid image upload destination.", 400);
    }

    let keyPrefix: string;
    let limitScope: string;
    let limitUserId: string;
    let maxBytes = ONE_MIB;

    if (purpose === "super-admin-restaurant" || purpose === "marketplace") {
      const session = await getSession();
      if (!session || session.role !== "super-admin") return jsonError("Please sign in as a platform administrator.", 401);

      if (purpose === "marketplace") {
        keyPrefix = `marketplace/${session.id}`;
        limitScope = session.id;
        limitUserId = session.id;
        maxBytes = MAX_MARKETPLACE_IMAGE_BYTES;
      } else {
        const restaurantId = z.string().uuid().safeParse(request.headers.get("x-restaurant-id"));
        if (!restaurantId.success) return jsonError("Choose a valid restaurant.", 400);
        const exists = await db.query.restaurants.findFirst({ where: eq(restaurants.id, restaurantId.data), columns: { id: true } });
        if (!exists) return jsonError("Restaurant not found.", 404);
        keyPrefix = `tenants/${restaurantId.data}/restaurant`;
        limitScope = restaurantId.data;
        limitUserId = session.id;
      }
    } else {
      const session = purpose === "restaurant"
        ? await requireRole(["admin"])
        : purpose === "profile"
          ? await requireRole([...STAFF_UPLOAD_ROLES])
          : await requireAdmin();
      if (!session.restaurantId) return jsonError("Your account is not linked to a restaurant.", 403);

      if ((purpose === "menu" || purpose === "deal") && session.role === "manager"
        && !hasPermission(session, "menu", "create") && !hasPermission(session, "menu", "update")) {
        return jsonError("You don’t have permission to upload menu images.", 403);
      }

      const folder = purpose === "profile" ? `profiles/${session.id}` : purpose === "deal" ? "deals" : purpose;
      keyPrefix = `tenants/${session.restaurantId}/${folder}`;
      limitScope = session.restaurantId;
      limitUserId = session.id;
    }

    const uploadLimit = await consumeAdminAttemptDecision("upload", limitScope, limitUserId, purpose === "marketplace" ? 50 : 100);
    if (!uploadLimit.allowed) {
      return jsonError("Upload request limit reached. Try again later.", 429, {
        "Retry-After": String(uploadLimit.retryAfterSeconds),
      });
    }

    const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    const extension = IMAGE_EXTENSIONS[contentType];
    if (!extension) return jsonError("Only JPEG, PNG, WebP, and AVIF images are allowed.", 415);

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return jsonError(`Image must be ${maxBytes / ONE_MIB} MB or smaller after compression.`, 413);
    }

    const image = await readImageBody(request, maxBytes);
    if (!image.byteLength) return jsonError("Choose an image to upload.", 400);
    if (image.byteLength > maxBytes) {
      return jsonError(`Image must be ${maxBytes / ONE_MIB} MB or smaller after compression.`, 413);
    }

    const publicUrlBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/+$/, "");
    if (!publicUrlBase) throw new Error("R2 public URL is not configured.");
    if (!R2_BUCKET_NAME) throw new Error("R2 bucket name is not configured.");

    const key = `${keyPrefix}/${randomUUID()}.${extension}`;
    await s3Client.send(new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      Body: image,
      ContentType: contentType,
      ContentLength: image.byteLength,
      CacheControl: "public, max-age=31536000, immutable",
    }));

    return NextResponse.json({ publicUrl: `${publicUrlBase}/${key}` });
  } catch (error) {
    if (error instanceof ImageTooLargeError) {
      return jsonError("Image is larger than the allowed upload size.", 413);
    }
    if (error instanceof RateLimitUnavailableError) {
      return jsonError("Image uploads are temporarily unavailable. Please try again shortly.", 503, {
        "Retry-After": "30",
        "Cache-Control": "no-store",
      });
    }
    console.error("[image-upload] Upload failed", error);
    const unauthorized = error instanceof Error && error.message.startsWith("UNAUTHORIZED:");
    return jsonError(
      unauthorized ? "You don’t have permission to upload this image." : "Image upload failed. Please try again or contact support if it keeps happening.",
      unauthorized ? 401 : 500,
    );
  }
}
