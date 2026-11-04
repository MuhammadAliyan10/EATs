import { randomBytes } from "node:crypto";

const ORDER_NUMBER_PREFIX = "CC-";
const ORDER_NUMBER_SUFFIX_LENGTH = 9;

export function generateOrderNumber(): string {
  const suffix = randomBytes(7).toString("base64url").slice(0, ORDER_NUMBER_SUFFIX_LENGTH);
  return `${ORDER_NUMBER_PREFIX}${suffix}`;
}
