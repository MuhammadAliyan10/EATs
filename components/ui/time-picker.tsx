"use client";

import { Clock3 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type TimePickerProps = {
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  "aria-label"?: string;
};

const quarterHours = Array.from({ length: 96 }, (_, index) => {
  const minutes = index * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

function formatTime(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return value;
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${match[2]} ${suffix}`;
}

export function TimePicker({ value, onValueChange, disabled, "aria-label": ariaLabel }: TimePickerProps) {
  const options = value && !quarterHours.includes(value) ? [value, ...quarterHours] : quarterHours;

  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger aria-label={ariaLabel} className="w-full sm:w-36">
        <Clock3 className="size-4 text-muted-foreground" />
        <SelectValue placeholder="Select time" />
      </SelectTrigger>
      <SelectContent className="max-h-64">
        {options.map((time) => <SelectItem key={time} value={time}>{formatTime(time)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
