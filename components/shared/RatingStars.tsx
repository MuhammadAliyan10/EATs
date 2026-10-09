import { Star } from "lucide-react";

export function RatingStars({ rating, className = "size-4" }: { rating: number; className?: string }) {
  const boundedRating = Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 0;

  return <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${boundedRating.toFixed(1)} out of 5 stars`}>
    {Array.from({ length: 5 }, (_, index) => {
      const fill = Math.min(1, Math.max(0, boundedRating - index));
      return <span key={index} className={`relative inline-block shrink-0 ${className}`} aria-hidden="true">
        <Star className="absolute inset-0 size-full fill-muted text-muted-foreground/30" />
        {fill > 0 ? <Star className="absolute inset-0 size-full fill-amber-400 text-amber-500" style={{ clipPath: `inset(0 ${(1 - fill) * 100}% 0 0)` }} /> : null}
      </span>;
    })}
  </span>;
}
