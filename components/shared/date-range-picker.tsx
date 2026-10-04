"use client";

import { useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import type { DateRange } from "react-day-picker";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

function toDate(value: string): Date | undefined {
  const parsed = parseISO(value);
  return isValid(parsed) ? parsed : undefined;
}

export function DateRangePicker({
  from,
  to,
  onChange,
  disabled = false,
  label = "Choose date range",
  className,
  maxDays,
  allowFuture = false,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
  maxDays?: number;
  allowFuture?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<{ base: string; range: DateRange | undefined } | null>(null);
  const valueKey = `${from}|${to}`;
  const range = pendingSelection?.base === valueKey
    ? pendingSelection.range
    : { from: toDate(from), to: toDate(to) };

  const displayLabel = range?.from
    ? range.to
      ? `${format(range.from, "MMM d, yyyy")} – ${format(range.to, "MMM d, yyyy")}`
      : `${format(range.from, "MMM d, yyyy")} – Select end date`
    : label;

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          // Start a fresh two-click range instead of letting the calendar
          // complete the old range as soon as its first new date is clicked.
          setPendingSelection({ base: valueKey, range: undefined });
        }
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={displayLabel}
          className={cn("h-10 w-full justify-start gap-2 px-3 font-normal sm:w-[270px]", className)}
        >
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{displayLabel}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="range"
          min={1}
          max={maxDays}
          numberOfMonths={2}
          defaultMonth={range?.from ?? toDate(from)}
          selected={range}
          onSelect={(nextRange) => {
            if (nextRange?.from && nextRange.to && nextRange.from.getTime() !== nextRange.to.getTime()) {
              onChange(format(nextRange.from, "yyyy-MM-dd"), format(nextRange.to, "yyyy-MM-dd"));
              setPendingSelection(null);
              setOpen(false);
            } else {
              setPendingSelection({ base: valueKey, range: nextRange });
            }
          }}
          disabled={allowFuture ? undefined : { after: new Date() }}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  );
}
