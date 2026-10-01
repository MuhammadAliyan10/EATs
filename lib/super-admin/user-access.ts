import type { TenantRole } from "@/lib/auth/session";

export type AccessSnapshot = {
  role: TenantRole;
  restaurantId: string;
  isActive: boolean;
};

export function isAccessSnapshotCurrent(current: AccessSnapshot, expected: AccessSnapshot): boolean {
  return current.role === expected.role && current.restaurantId === expected.restaurantId && current.isActive === expected.isActive;
}

export function needsAdminReplacement(input: {
  role: TenantRole;
  isActive: boolean;
  nextRole?: TenantRole;
  nextIsActive?: boolean;
  activeAdminCount: number;
}): boolean {
  const losesActiveAdmin = input.role === "admin" && input.isActive &&
    ((input.nextRole !== undefined && input.nextRole !== "admin") || input.nextIsActive === false);
  return losesActiveAdmin && input.activeAdminCount <= 1;
}

export function needsOperationalReassignment(role: TenantRole): boolean {
  return role === "rider" || role === "waiter";
}
