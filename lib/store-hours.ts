import { z } from "zod";

const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const daySchema = z.object({
  enabled: z.boolean(),
  opensAt: timeSchema,
  closesAt: timeSchema,
});

export const businessHoursSchema = z.object({
  enabled: z.boolean(),
  timeZone: z.string().min(1).max(80).refine((value) => {
    try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
  }, "Choose a valid IANA time zone."),
  days: z.object({
    sun: daySchema, mon: daySchema, tue: daySchema, wed: daySchema,
    thu: daySchema, fri: daySchema, sat: daySchema,
  }),
  closedDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date.")).max(100),
});

export type BusinessHours = z.infer<typeof businessHoursSchema>;

const dayKeys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
type DayKey = typeof dayKeys[number];

function localParts(date: Date, timeZone: string) {
  const values = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => values.find((part) => part.type === type)?.value ?? "";
  const weekday = get("weekday").toLowerCase().slice(0, 3) as DayKey;
  return {
    weekday,
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

function isInWindow(minutes: number, opensAt: string, closesAt: string) {
  const [openHour, openMinute] = opensAt.split(":").map(Number);
  const [closeHour, closeMinute] = closesAt.split(":").map(Number);
  const start = openHour * 60 + openMinute;
  const end = closeHour * 60 + closeMinute;
  return end > start ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export function isWithinBusinessHours(schedule: BusinessHours, now = new Date()) {
  if (!schedule.enabled) return true;
  const local = localParts(now, schedule.timeZone);
  if (schedule.closedDates.includes(local.date)) return false;

  const today = schedule.days[local.weekday];
  if (today.enabled && isInWindow(local.minutes, today.opensAt, today.closesAt)) return true;

  // An overnight shift belongs to the day on which it opened.
  const previousDay = dayKeys[(dayKeys.indexOf(local.weekday) + 6) % 7];
  const previous = schedule.days[previousDay];
  if (previous.enabled) {
    const [openHour, openMinute] = previous.opensAt.split(":").map(Number);
    const [closeHour, closeMinute] = previous.closesAt.split(":").map(Number);
    if (closeHour * 60 + closeMinute <= openHour * 60 + openMinute && local.minutes < closeHour * 60 + closeMinute) return true;
  }
  return false;
}
