"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CoverageCity } from "@/lib/storefront/pakistan-coverage";

const PakistanCoverageMap = dynamic(() => import("./PakistanCoverageMap"), {
  ssr: false,
  loading: () => <div aria-label="Loading Eats coverage map" className="aspect-[1/0.82] w-full animate-pulse rounded-2xl bg-muted" />,
});

export function LandingCoverageSection({ cities }: { cities: CoverageCity[] }) {
  const sectionRef = useRef<HTMLElement>(null);
  const [shouldLoadMap, setShouldLoadMap] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || shouldLoadMap) return;
    if (typeof IntersectionObserver === "undefined") {
      setTimeout(() => setShouldLoadMap(true), 0);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setShouldLoadMap(true);
        observer.disconnect();
      }
    }, { rootMargin: "240px" });
    observer.observe(section);
    return () => observer.disconnect();
  }, [shouldLoadMap]);

  return (
    <section ref={sectionRef} aria-labelledby="supported-cities-title" data-eats-guide="coverage" className="min-h-[100svh] border-y border-border/60 bg-muted/30 py-8 sm:py-10">
      <div className="mx-auto max-w-[90rem] px-4 sm:px-6 lg:px-8">
        <header className="mx-auto mb-4 max-w-2xl text-center sm:mb-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-primary">Availability</p>
          <h2 id="supported-cities-title" className="text-3xl font-extrabold tracking-[-0.04em] text-foreground sm:text-4xl">Growing city by city.</h2>
          <p className="mt-3 text-base leading-7 text-muted-foreground">See where Eats is available across Pakistan.</p>
        </header>

        {cities.length === 0 ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-border bg-background px-6 py-10 text-center">
            <MapPin className="mx-auto size-6 text-primary" aria-hidden="true" />
            <p className="mt-3 font-semibold text-foreground">Eats is preparing its first city launch.</p>
            <p className="mt-1 text-sm text-muted-foreground">Check back soon to discover local restaurants and food.</p>
          </div>
        ) : (
          <>
            <div className="mx-auto max-w-7xl">
              <div className="min-w-0">
                {shouldLoadMap ? <MapErrorBoundary><PakistanCoverageMap cities={cities} /></MapErrorBoundary> : <div aria-label="Pakistan coverage map loads when visible" className="h-[70vh] min-h-[28rem] max-h-[50rem] w-full animate-pulse bg-muted/20" />}
              </div>

              <div className="mt-6">
              <h3 className="text-base font-semibold text-foreground">Available cities</h3>
              <p className="mt-1 text-sm text-muted-foreground">Choose a city to explore its marketplace.</p>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Cities where Eats is available">
                {cities.map((city) => (
                  <li key={city.slug}>
                    <Button asChild variant="outline" className="h-12 w-full justify-start gap-2 border-primary/25 bg-primary/5 text-left hover:bg-primary/10">
                      <Link href={`/${encodeURIComponent(city.slug)}`}><MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" /><span className="truncate font-medium text-primary">{city.name}</span><ArrowRight className="ml-auto size-4 shrink-0 text-primary" aria-hidden="true" /></Link>
                    </Button>
                  </li>
                ))}
              </ul>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

class MapErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <div role="status" className="flex aspect-[1/0.82] items-center justify-center rounded-xl bg-muted/40 p-6 text-center text-sm text-muted-foreground">The coverage map is temporarily unavailable. The available city links are listed below.</div>;
    }
    return this.props.children;
  }
}
