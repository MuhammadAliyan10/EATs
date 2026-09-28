"use server";

import { getSession } from "@/lib/auth/session";
import { s3Client, R2_BUCKET_NAME } from "@/lib/s3";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export async function getPresignedUploadUrl(fileName: string, contentType: string, fileSize: number) {
  const session = await getSession();
  if (!session || !session.restaurantId) {
    throw new Error("Unauthorized: No restaurant context");
  }

  // 1MB limit
  if (fileSize > 1024 * 1024) {
    throw new Error("File size exceeds 1MB limit");
  }

  // Strict MIME Type Validation
  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/avif"];
  if (!allowedTypes.includes(contentType)) {
    throw new Error("Invalid file type. Only JPEG, PNG, WEBP, and AVIF are allowed.");
  }

  const cleanFileName = fileName.replace(/\s+/g, '-');
  const key = `tenants/${session.restaurantId}/menu/${Date.now()}-${cleanFileName}`;

  const command = new PutObjectCommand({
    Bucket: R2_BUCKET_NAME!,
    Key: key,
    ContentType: contentType,
  });

  const presignedUrl = await getSignedUrl(s3Client, command, { expiresIn: 60 });
  const publicUrl = `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${key}`;

  return { presignedUrl, publicUrl };
}
