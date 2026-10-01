import { sql, type SQLWrapper } from "drizzle-orm";
import { normalizePakistaniMobile } from "@/lib/phone-validation";

export function normalizePakistaniPhone(phone: string): string {
  return normalizePakistaniMobile(phone);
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
