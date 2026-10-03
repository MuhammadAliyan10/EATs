"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import type { DateRange } from "react-day-picker";
import { CalendarDays, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface FinanceDateFilterProps {
  from?: string;
  to?: string;
}

const PRESETS = [
  { label: "Today", days: 0 },
  { label: "7 days", days: 6 },
  { label: "30 days", days: 29 },
  { label: "This month", days: -1 },
] as const;

export function FinanceDateFilter({ from, to }: FinanceDateFilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [range, setRange] = useState<DateRange | undefined>(() => ({
    from: from ? parseISO(from) : new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    to: to ? parseISO(to) : new Date(),
  }));

  const pushRange = (start: Date, end: Date) => {
    if (end < start) {
      toast.error("The end date must be on or after the start date.");
      return;
    }
    if (differenceInCalendarDays(end, start) > 365) {
      toast.error("Choose a date range of 366 days or less.");
      return false;
    }
    const query = new URLSearchParams({ from: format(start, "yyyy-MM-dd"), to: format(end, "yyyy-MM-dd") });
    startTransition(() => router.push(`${pathname}?${query.toString()}`));
    return true;
  };

  const applyPreset = (days: number) => {
    const end = new Date();
    const start = days === -1
      ? new Date(end.getFullYear(), end.getMonth(), 1)
      : addDays(end, -days);
    setRange({ from: start, to: end });
    pushRange(start, end);
  };

  const displayRange = range?.from
    ? range.to
      ? `${format(range.from, "MMM d")} – ${format(range.to, "MMM d, yyyy")}`
      : format(range.from, "MMM d, yyyy")
    : "Choose dates";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 rounded-lg border bg-muted/30 p-1">
        {PRESETS.map((preset) => (
          <Button
            key={preset.label}
            type="button"
            variant="ghost"
            size="sm"
            disabled={isPending}
            onClick={() => applyPreset(preset.days)}
            className="h-7 px-2.5 text-xs"
          >
            {preset.label}
          </Button>
        ))}
      </div>
      <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-9 max-w-[260px] justify-start gap-2 px-3 font-medium" disabled={isPending}>
            <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
            <span className="truncate">{displayRange}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-0">
          <Calendar
            mode="range"
            min={1}
            resetOnSelect
            selected={range}
            onSelect={(nextRange) => {
              setRange(nextRange);
              if (nextRange?.from && nextRange.to) {
                if (pushRange(nextRange.from, nextRange.to)) setPickerOpen(false);
              }
            }}
            disabled={{ after: new Date() }}
            numberOfMonths={2}
            autoFocus
          />
        </PopoverContent>
      </Popover>
      <Button type="button" variant="ghost" size="sm" onClick={() => window.print()} className={cn("h-9 gap-2 px-3", isPending && "opacity-60")}>
        <Printer className="h-4 w-4" />
        Print
      </Button>
    </div>
  );
}
