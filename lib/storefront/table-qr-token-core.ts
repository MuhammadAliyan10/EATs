import { randomBytes } from "node:crypto";

/** Generate the same URL-safe 256-bit token used by the table QR actions. */
export function createTableQrToken(): string {
  return randomBytes(32).toString("base64url");
}
