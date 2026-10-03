"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface SearchableOptionItem {
  value: string;
  label: string;
}

export function SearchableOption({
  value,
  items,
  onValueChange,
  placeholder,
  searchPlaceholder,
  emptyMessage = "No matching options.",
  disabled = false,
  invalid = false,
}: {
  value: string;
  items: SearchableOptionItem[];
  onValueChange: (value: string) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyMessage?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = items.find((item) => item.value === value);
  const matches = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return query ? items.filter((item) => `${item.label} ${item.value}`.toLocaleLowerCase().includes(query)) : items;
  }, [items, search]);

  return (
    <Popover open={open} onOpenChange={(nextOpen) => { setOpen(nextOpen); if (!nextOpen) setSearch(""); }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-invalid={invalid} disabled={disabled} className="h-10 w-full justify-between gap-2 px-3 text-left font-normal">
          <span className={cn("min-w-0 truncate", !selected && "text-muted-foreground")}>{selected?.label ?? placeholder}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <Input autoComplete="off" aria-label={searchPlaceholder} className="h-10 border-0 px-0 shadow-none focus-visible:ring-0" placeholder={searchPlaceholder} value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div role="listbox" className="max-h-64 overflow-y-auto p-1">
          {matches.length ? matches.map((item) => (
            <button key={item.value} type="button" role="option" aria-selected={value === item.value} className="flex min-h-10 w-full items-center justify-between gap-3 rounded-sm px-2 text-left text-sm hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:outline-none" onClick={() => { onValueChange(item.value); setOpen(false); setSearch(""); }}>
              <span className="min-w-0 truncate">{item.label}</span>
              <Check className={cn("size-4 shrink-0", value === item.value ? "opacity-100" : "opacity-0")} aria-hidden="true" />
            </button>
          )) : <p className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyMessage}</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
