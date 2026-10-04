"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { format, isValid, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** A single-date control. Selecting one day commits immediately and closes it. */
export function DatePicker({
  value,
  onChange,
  label = "Choose date",
  disabled = false,
  className,
  displayFormat = "MMM d, yyyy",
  minDate,
  maxDate,
}: {
  value?: string;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
  displayFormat?: string;
  minDate?: string;
  maxDate?: string;
}) {
  const [open, setOpen] = useState(false);
  const parsed = value ? parseISO(value) : undefined;
  const selected = parsed && isValid(parsed) ? parsed : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={label}
          className={cn("h-10 justify-start gap-2 px-3 font-normal", className)}
        >
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
          <span>{selected ? format(selected, displayFormat) : label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          disabled={(date) => Boolean(
            (minDate && date < parseISO(minDate)) ||
            (maxDate && date > parseISO(maxDate))
          )}
          onSelect={(date) => {
            onChange(date ? format(date, "yyyy-MM-dd") : "");
            if (date) setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
