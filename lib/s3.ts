import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { assertTenantAssetKey } from "@/lib/storage/tenant-assets";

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

export async function deleteTenantAsset(input: { restaurantId: string; key: string }): Promise<void> {
  const key = assertTenantAssetKey(input.restaurantId, input.key);
  if (!R2_BUCKET_NAME) throw new Error("R2 bucket name is missing.");
  await s3Client.send(new DeleteObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
}

export async function deleteMarketplaceAsset(key: string): Promise<void> {
  // Marketplace uploads are scoped to a super-admin user directory. Only allow
  // keys created under that namespace, never arbitrary bucket paths.
  if (!/^marketplace\/[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,240}$/.test(key)) {
    throw new Error("Invalid marketplace asset key.");
  }
  if (!R2_BUCKET_NAME) throw new Error("R2 bucket name is missing.");
  await s3Client.send(new DeleteObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
}
