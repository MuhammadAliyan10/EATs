import "server-only";

import { randomBytes } from "node:crypto";

export function createTableQrToken(): string {
  return randomBytes(32).toString("base64url");
}
