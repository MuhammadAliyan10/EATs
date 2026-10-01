/** Shared Pakistani mobile validation for browser forms and server actions. */
export function normalizePakistaniMobile(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("0092")) return digits.slice(2);
  if (digits.startsWith("92") && digits.length === 12) return digits;
  if (digits.length === 11 && digits.startsWith("03")) return `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("3")) return `92${digits}`;
  return digits;
}

export function isValidPakistaniMobile(value: string): boolean {
  return /^923[0-9]{9}$/.test(normalizePakistaniMobile(value));
}
