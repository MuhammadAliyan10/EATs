import { ArrowUpRight, BadgePercent, MapPin, Search, Store, Utensils } from "lucide-react";

export function LandingAppPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[34rem] animate-in fade-in slide-in-from-bottom-8 duration-1000" aria-hidden="true">
      {/* Background Glow */}
      <div className="absolute -inset-1 rounded-[2.5rem] bg-gradient-to-br from-primary/30 via-transparent to-primary/10 blur-2xl opacity-60"></div>
      
      {/* Main Container - Floating Animation */}
      <div className="relative rounded-3xl border border-border/60 bg-card/80 backdrop-blur-md p-4 shadow-2xl shadow-primary/5 sm:rounded-[2.5rem] sm:p-6 transition-transform hover:-translate-y-2 duration-500">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Eats</p>
            <p className="mt-1 text-lg font-bold leading-tight text-foreground">Find something good</p>
          </div>
          <span className="flex size-10 items-center justify-center rounded-full bg-muted text-foreground">
            <MapPin className="size-5" />
          </span>
        </div>

        <div className="mt-4 flex h-11 items-center gap-2 rounded-lg border border-border/70 bg-background px-3 text-sm text-muted-foreground">
          <Search className="size-4 shrink-0" />
          <span>Food, restaurants, or deals</span>
        </div>

        <div className="mt-3 flex gap-2 overflow-hidden">
          {[
            { label: "Restaurants", Icon: Store },
            { label: "Food", Icon: Utensils },
            { label: "Deals", Icon: BadgePercent },
          ].map(({ label, Icon }) => (
            <span key={label} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border/70 px-3 text-xs font-medium text-foreground">
              <Icon className="size-3.5 text-primary" />{label}
            </span>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-border/70 bg-background p-3">
            <div className="mb-3 flex aspect-[1.8/1] items-center justify-center rounded-lg bg-secondary text-primary">
              <Utensils className="size-7" />
            </div>
            <p className="truncate text-sm font-semibold text-foreground">Local food picks</p>
            <p className="mt-1 text-xs text-muted-foreground">Browse dishes nearby</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-background p-3">
            <div className="mb-3 flex aspect-[1.8/1] items-center justify-center rounded-lg bg-muted text-primary">
              <BadgePercent className="size-7" />
            </div>
            <p className="truncate text-sm font-semibold text-foreground">Restaurant deals</p>
            <p className="mt-1 text-xs text-muted-foreground">See current offers</p>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-4 right-3 hidden items-center gap-2 rounded-xl border border-border/80 bg-card px-4 py-3 text-sm font-semibold text-foreground shadow-sm sm:flex">
        <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <ArrowUpRight className="size-4" />
        </span>
        Explore your city
      </div>
    </div>
  );
}
