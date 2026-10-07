"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, "0"));

/** 24-hour wall-clock time picker. Values remain HH:mm strings; no timezone conversion occurs. */
export function TimePicker({
  value,
  onChange,
  label,
  disabled = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const [rawHour, rawMinute] = value.split(":");
  const hour = HOURS.includes(rawHour) ? rawHour : "09";
  const minute = MINUTES.includes(rawMinute) ? rawMinute : "00";

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Select value={hour} onValueChange={(nextHour) => onChange(`${nextHour}:${minute}`)} disabled={disabled}>
        <SelectTrigger aria-label={`${label} hour`} className="h-9 w-[4.5rem] justify-center px-2 text-sm tabular-nums"><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-64 min-w-16">{HOURS.map((option) => <SelectItem key={option} value={option} className="justify-center tabular-nums">{option}</SelectItem>)}</SelectContent>
      </Select>
      <span aria-hidden="true" className="font-medium">:</span>
      <Select value={minute} onValueChange={(nextMinute) => onChange(`${hour}:${nextMinute}`)} disabled={disabled}>
        <SelectTrigger aria-label={`${label} minute`} className="h-9 w-[4.5rem] justify-center px-2 text-sm tabular-nums"><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-64 min-w-16">{MINUTES.map((option) => <SelectItem key={option} value={option} className="justify-center tabular-nums">{option}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}
