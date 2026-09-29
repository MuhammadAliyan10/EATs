import { sql, type SQLWrapper } from "drizzle-orm";

export function normalizePakistaniPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0092")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("03")) return `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("3")) return `92${digits}`;
  return digits;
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
