"use client";

import { useEffect, useState, Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { PageLoader } from "./page-loader";

function RouteTransitionLogic() {
  const [startedAtRoute, setStartedAtRoute] = useState<string | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const isNavigating = startedAtRoute === routeKey;

  useEffect(() => {
    const handleStart = () => {
      const currentRouteKey = `${window.location.pathname}?${window.location.search.slice(1)}`;
      setStartedAtRoute(currentRouteKey);
      setTimeout(() => setStartedAtRoute((current) => current === currentRouteKey ? null : current), 5000);
    };
    window.addEventListener("start-route-transition", handleStart);
    return () => window.removeEventListener("start-route-transition", handleStart);
  }, []);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest("a");
      if (!target) return;
      
      const href = target.getAttribute("href");
      if (!href) return;
      
      if (
        target.target === "_blank" ||
        href.startsWith("http") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("#") ||
        e.ctrlKey || e.metaKey || e.altKey || e.shiftKey
      ) {
        return;
      }
      
      const currentUrl = window.location.href.split('#')[0];
      const targetUrl = (target as HTMLAnchorElement).href.split('#')[0];
      
      if (targetUrl && targetUrl !== currentUrl) {
        const currentRouteKey = `${window.location.pathname}?${window.location.search.slice(1)}`;
        setStartedAtRoute(currentRouteKey);
        setTimeout(() => setStartedAtRoute((current) => current === currentRouteKey ? null : current), 5000);
      }
    };

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, []);

  return <PageLoader isNavigating={isNavigating} />;
}

export function RouteTransitionProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <RouteTransitionLogic />
      </Suspense>
      {children}
    </>
  );
}
