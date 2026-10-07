"use client";

import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/shared/date-range-picker";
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
  const currentFrom = from || format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), "yyyy-MM-dd");
  const currentTo = to || format(new Date(), "yyyy-MM-dd");

  const pushRange = (start: Date, end: Date) => {
    if (end < start) {
      toast.error("The end date must be on or after the start date.");
      return;
    }
    if (differenceInCalendarDays(end, start) > 365) {
      toast.error("Choose a date range of 366 days or less.");
      return false;
    }
    const query = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    query.set("from", format(start, "yyyy-MM-dd"));
    query.set("to", format(end, "yyyy-MM-dd"));
    startTransition(() => router.push(`${pathname}?${query.toString()}`));
    return true;
  };

  const applyPreset = (days: number) => {
    const end = new Date();
    const start = days === -1
      ? new Date(end.getFullYear(), end.getMonth(), 1)
      : addDays(end, -days);
    pushRange(start, end);
  };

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
      <DateRangePicker
        from={currentFrom}
        to={currentTo}
        onChange={(start, end) => pushRange(parseISO(start), parseISO(end))}
        disabled={isPending}
        label="Choose dates"
        maxDays={366}
        className="h-9 max-w-[260px] font-medium"
      />
      <Button type="button" variant="ghost" size="sm" onClick={() => window.print()} className={cn("h-9 gap-2 px-3", isPending && "opacity-60")}>
        <Printer className="h-4 w-4" />
        Print
      </Button>
    </div>
  );
}
