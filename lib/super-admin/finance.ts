export const FINANCE_TIME_ZONE = "Asia/Karachi";

export type FinanceRange = "today" | "yesterday" | "7d" | "30d" | "this_month" | "last_month" | "90d" | "this_year" | "custom";

const dateKey = (date: Date) => new Intl.DateTimeFormat("en-CA", {
  timeZone: FINANCE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(date);

const fromDateKey = (key: string) => new Date(`${key}T00:00:00+05:00`);
const shiftDateKey = (key: string, days: number) => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export function resolveFinancePeriod(
  range: FinanceRange,
  customFrom?: string,
  customTo?: string,
  now = new Date(),
) {
  const today = dateKey(now);
  let startKey: string;
  let endKey: string;
  switch (range) {
    case "today": startKey = today; endKey = shiftDateKey(today, 1); break;
    case "yesterday": startKey = shiftDateKey(today, -1); endKey = today; break;
    case "7d": startKey = shiftDateKey(today, -6); endKey = shiftDateKey(today, 1); break;
    case "30d": startKey = shiftDateKey(today, -29); endKey = shiftDateKey(today, 1); break;
    case "90d": startKey = shiftDateKey(today, -89); endKey = shiftDateKey(today, 1); break;
    case "this_month": startKey = `${today.slice(0, 7)}-01`; endKey = shiftDateKey(today, 1); break;
    case "last_month": {
      const firstThisMonth = `${today.slice(0, 7)}-01`;
      endKey = firstThisMonth;
      startKey = `${shiftDateKey(firstThisMonth, -1).slice(0, 7)}-01`;
      break;
    }
    case "this_year": startKey = `${today.slice(0, 4)}-01-01`; endKey = shiftDateKey(today, 1); break;
    case "custom": {
      if (!customFrom || !customTo || !/^\d{4}-\d{2}-\d{2}$/.test(customFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(customTo)) {
        throw new Error("Choose a valid custom date range.");
      }
      if ([customFrom, customTo].some((value) => new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value)) {
        throw new Error("Choose real calendar dates for the custom range.");
      }
      startKey = customFrom;
      endKey = shiftDateKey(customTo, 1);
      break;
    }
  }
  const start = fromDateKey(startKey);
  const end = fromDateKey(endKey);
  const maxSpanMs = 366 * 24 * 60 * 60 * 1000;
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end || end.getTime() - start.getTime() > maxSpanMs) {
    throw new Error("Finance date range must be valid and no longer than 366 days.");
  }
  const duration = end.getTime() - start.getTime();
  return {
    start,
    end,
    previousStart: new Date(start.getTime() - duration),
    previousEnd: start,
    startKey,
    endKeyExclusive: endKey,
  };
}

/** Rolling analytics windows follow full Pakistan calendar days, including today. */
export function resolveRollingFinancePeriod(days: 7 | 30 | 90 | 365, now = new Date()) {
  const today = dateKey(now);
  const startKey = shiftDateKey(today, 1 - days);
  const endKey = shiftDateKey(today, 1);
  const start = fromDateKey(startKey);
  const end = fromDateKey(endKey);
  const duration = end.getTime() - start.getTime();
  return {
    start,
    end,
    previousStart: new Date(start.getTime() - duration),
    previousEnd: start,
    startKey,
    endKeyExclusive: endKey,
  };
}

/** Convert a database integer representation without silently rounding money. */
export function safeFinanceInteger(value: number | string | bigint | null | undefined): number {
  if (value == null) return 0;
  let exact: bigint;
  if (typeof value === "bigint") exact = value;
  else if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("Finance amount exceeds JavaScript's safe integer range.");
    exact = BigInt(value);
  } else {
    if (!/^-?\d+$/.test(value)) throw new Error("Finance query returned a non-integer amount.");
    exact = BigInt(value);
  }
  if (exact > BigInt(Number.MAX_SAFE_INTEGER) || exact < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error("Finance amount exceeds JavaScript's safe integer range.");
  }
  return Number(exact);
}

export function percentageChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
    const numerator = (BigInt(current) - BigInt(previous)) * BigInt(10_000);
  return Number(numerator / BigInt(Math.abs(previous))) / 100;
}

export function exactAverage(total: number, count: number): number | null {
  if (count <= 0) return null;
  return Number(BigInt(total) / BigInt(count));
}
