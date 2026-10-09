import { Star } from "lucide-react";

export function StarRatingInput({ rating, onChange }: { rating: number; onChange: (rating: number) => void }) {
  const boundedRating = Number.isFinite(rating) ? Math.min(5, Math.max(1, rating)) : 1;

  function adjustRating(delta: number) {
    onChange(Math.min(5, Math.max(1, Math.round((boundedRating + delta) * 10) / 10)));
  }

  return <div className="flex items-center gap-1" role="group" aria-label={`Choose rating, currently ${boundedRating.toFixed(1)} out of 5`}>
    {Array.from({ length: 5 }, (_, index) => {
      const fill = Math.min(1, Math.max(0, boundedRating - index));
      const lowRating = Math.max(1, Math.round((index + 0.1) * 10) / 10);
      const highRating = index + 1;

      return <button key={index} type="button" aria-label={`Set rating from ${lowRating.toFixed(1)} to ${highRating.toFixed(1)} stars. Click across the star for tenths.`} aria-pressed={Math.ceil(boundedRating) === index + 1} onClick={(event) => {
        if (event.detail === 0) {
          onChange(Math.max(1, index + 1));
          return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(rect.width, 1)));
        onChange(Math.max(1, Math.min(5, Math.round((index + fraction) * 10) / 10)));
      }} onKeyDown={(event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowUp") { event.preventDefault(); adjustRating(0.1); }
        if (event.key === "ArrowLeft" || event.key === "ArrowDown") { event.preventDefault(); adjustRating(-0.1); }
        if (event.key === "Home") { event.preventDefault(); onChange(1); }
        if (event.key === "End") { event.preventDefault(); onChange(5); }
      }} className="flex size-9 shrink-0 items-center justify-center rounded-md p-1 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="relative size-7" aria-hidden="true">
          <Star className="absolute inset-0 size-full fill-muted text-muted-foreground/30" />
          {fill > 0 ? <Star className="absolute inset-0 size-full fill-amber-400 text-amber-500" style={{ clipPath: `inset(0 ${(1 - fill) * 100}% 0 0)` }} /> : null}
        </span>
      </button>;
    })}
  </div>;
}
