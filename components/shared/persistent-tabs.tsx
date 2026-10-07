"use client";

import { Suspense, type ReactNode } from "react";
import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Tabs } from "@/components/ui/tabs";

type PersistentTabsProps = {
  children: ReactNode;
  defaultValue: string;
  allowedValues: readonly string[];
  queryKey?: string;
  className?: string;
  onValueChange?: (value: string) => void;
};

/** Page-level tabs backed by a validated query parameter. Modal tabs should use Tabs directly. */
export function PersistentTabs({
  children,
  defaultValue,
  allowedValues,
  queryKey = "tab",
  className,
  onValueChange,
}: PersistentTabsProps) {
  return (
    <Suspense fallback={<Tabs defaultValue={defaultValue} className={className}>{children}</Tabs>}>
      <PersistentTabsState
        defaultValue={defaultValue}
        allowedValues={allowedValues}
        queryKey={queryKey}
        className={className}
        onValueChange={onValueChange}
      >
        {children}
      </PersistentTabsState>
    </Suspense>
  );
}

function PersistentTabsState({
  children,
  defaultValue,
  allowedValues,
  queryKey,
  className,
  onValueChange,
}: Omit<PersistentTabsProps, "queryKey"> & { queryKey: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedValue = searchParams.get(queryKey);
  const value = requestedValue && allowedValues.includes(requestedValue) ? requestedValue : defaultValue;
  const callbackRef = useRef(onValueChange);
  useEffect(() => {
    callbackRef.current = onValueChange;
  }, [onValueChange]);

  useEffect(() => {
    callbackRef.current?.(value);
  }, [value]);

  function changeTab(nextValue: string) {
    if (!allowedValues.includes(nextValue)) return;
    onValueChange?.(nextValue);
    const params = new URLSearchParams(searchParams.toString());
    if (nextValue === defaultValue) params.delete(queryKey);
    else params.set(queryKey, nextValue);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return <Tabs value={value} onValueChange={changeTab} className={className}>{children}</Tabs>;
}
