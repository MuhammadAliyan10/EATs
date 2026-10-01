"use client";

import { Button } from "@/components/ui/button";

export function StatusConfirm({ name, active, onConfirm }: { name: string; active: boolean; onConfirm: (next: boolean) => void }) {
  return <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" aria-label={`${active ? "Pause" : "Activate"} ${name}`} onClick={() => onConfirm(!active)}>{active ? "Pause" : "Activate"}</Button>;
}
