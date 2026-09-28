import { S3Client } from "@aws-sdk/client-s3";

if (!process.env.R2_ACCOUNT_ID) throw new Error("R2_ACCOUNT_ID is missing");
if (!process.env.R2_ACCESS_KEY_ID) throw new Error("R2_ACCESS_KEY_ID is missing");
if (!process.env.R2_SECRET_ACCESS_KEY) throw new Error("R2_SECRET_ACCESS_KEY is missing");

const endpointUrl = process.env.R2_ACCOUNT_ID.startsWith('https://') 
  ? process.env.R2_ACCOUNT_ID.split('/')[0] + "//" + process.env.R2_ACCOUNT_ID.split('/')[2] 
  : `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;

export const s3Client = new S3Client({
  region: "auto",
  endpoint: endpointUrl,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

export const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME || (process.env.R2_ACCOUNT_ID!.includes('/') ? process.env.R2_ACCOUNT_ID!.split('/').pop() : "");

import { DeleteObjectCommand } from "@aws-sdk/client-s3";

export async function deleteImageFromR2(fileUrl: string) {
  if (!fileUrl) return;
  const publicUrlBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  if (!publicUrlBase || !fileUrl.startsWith(publicUrlBase)) {
    return; // Not an R2 image managed by us
  }
  
  // Extract key by removing the public URL base and the leading slash
  const key = fileUrl.replace(publicUrlBase, "").replace(/^\//, "");
  
  const bucketName = process.env.R2_BUCKET_NAME || (process.env.R2_ACCOUNT_ID!.includes('/') ? process.env.R2_ACCOUNT_ID!.split('/').pop() : "");

  if (!bucketName) {
    console.error("Missing R2 bucket name for deletion");
    return;
  }

  try {
    const command = new DeleteObjectCommand({
      Bucket: bucketName,
      Key: key,
    });
    await s3Client.send(command);
  } catch (error) {
    console.error("Failed to delete image from R2:", error);
  }
}
