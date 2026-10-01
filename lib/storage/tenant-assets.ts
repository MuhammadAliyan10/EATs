const TENANT_ROOT = "tenants";

export function getTenantAssetPrefix(restaurantId: string): string {
  return `${TENANT_ROOT}/${restaurantId}/`;
}

export function assertTenantAssetKey(restaurantId: string, key: string): string {
  const prefix = getTenantAssetPrefix(restaurantId);
  if (
    !key.startsWith(prefix) ||
    key.length <= prefix.length ||
    key.includes("\\") ||
    key.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error("Asset key does not belong to the authenticated restaurant.");
  }
  return key;
}

export function getVerifiedTenantAssetKey(
  fileUrl: string,
  restaurantId: string,
  publicUrlBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL,
): string | null {
  if (!publicUrlBase) return null;

  try {
    const asset = new URL(fileUrl);
    const base = new URL(publicUrlBase);
    if (asset.origin !== base.origin || asset.search || asset.hash) return null;

    const basePath = base.pathname.replace(/\/+$/, "");
    const expectedStart = `${basePath}/`;
    if (!asset.pathname.startsWith(expectedStart)) return null;

    const encodedKey = asset.pathname.slice(expectedStart.length);
    if (/%2f|%5c/i.test(encodedKey)) return null;
    const key = decodeURIComponent(encodedKey);
    return assertTenantAssetKey(restaurantId, key);
  } catch {
    return null;
  }
}

export function isVerifiedTenantAssetUrl(fileUrl: string, restaurantId: string): boolean {
  return getVerifiedTenantAssetKey(fileUrl, restaurantId) !== null;
}
