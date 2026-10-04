import { sql, type SQLWrapper } from "drizzle-orm";
import { normalizePakistaniMobile } from "@/lib/phone-validation";

export function normalizePakistaniPhone(phone: string): string {
  return normalizePakistaniMobile(phone);
}

/** Canonical customer-account phone key (local 03xxxxxxxxx form). */
export function canonicalPakistaniPhone(phone: string): string | null {
  const e164Digits = normalizePakistaniMobile(phone);
  if (!/^923[0-9]{9}$/.test(e164Digits)) return null;
  return `0${e164Digits.slice(2)}`;
}

/** WhatsApp Cloud API expects the international number without a leading plus. */
export function pakistaniPhoneForWhatsApp(canonicalPhone: string): string {
  return `92${canonicalPhone.slice(1)}`;
}

export const normalizedPakistaniPhoneSql = (expression: SQLWrapper) => {
  const digits = sql<string>`regexp_replace(${expression}, '[^0-9]', '', 'g')`;
  return sql<string>`CASE
    WHEN length(${digits}) = 11 AND ${digits} LIKE '03%' THEN '92' || substring(${digits} from 2)
    WHEN length(${digits}) = 10 AND ${digits} LIKE '3%' THEN '92' || ${digits}
    WHEN ${digits} LIKE '0092%' THEN substring(${digits} from 3)
    ELSE ${digits}
  END`;
};
