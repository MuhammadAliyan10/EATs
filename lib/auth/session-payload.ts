import { z } from "zod";
import { RBACMatrixSchema } from "@/lib/auth/rbac";

const baseClaims = {
  id: z.string().uuid(),
  email: z.string().email().max(255),
  name: z.string().trim().min(1).max(120),
  sessionVersion: z.number().int().min(1),
};

export const platformSessionSchema = z.object({
  ...baseClaims,
  role: z.literal("super-admin"),
}).strict();

export const tenantSessionSchema = z.object({
  ...baseClaims,
  role: z.enum(["admin", "manager", "kitchen", "waiter", "rider", "customer"]),
  restaurantId: z.string().uuid(),
  restaurantName: z.string().trim().min(1).max(255),
  permissions: RBACMatrixSchema.extend({
    maxDiscountPercentage: z.number().int().min(0).max(100),
  }).strict(),
}).strict();

export const sessionPayloadSchema = z.union([platformSessionSchema, tenantSessionSchema]);
export type ValidatedSessionPayload = z.infer<typeof sessionPayloadSchema>;

export function parseSessionClaims(payload: unknown): ValidatedSessionPayload | null {
  if (!payload || typeof payload !== "object") return null;
  const claims = payload as Record<string, unknown>;
  const candidate = claims.role === "super-admin"
    ? { id: claims.id, email: claims.email, name: claims.name, role: claims.role, sessionVersion: claims.sessionVersion }
    : { id: claims.id, email: claims.email, name: claims.name, role: claims.role, restaurantId: claims.restaurantId, restaurantName: claims.restaurantName, permissions: claims.permissions, sessionVersion: claims.sessionVersion };
  const parsed = sessionPayloadSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}
