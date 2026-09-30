import Image from "next/image";
import { cn } from "@/lib/utils";

interface EatsBrandProps {
  compact?: boolean;
  className?: string;
  wordmarkClassName?: string;
  markSize?: number;
  priority?: boolean;
}

export function EatsBrand({ compact = false, className, wordmarkClassName, markSize = 32, priority = false }: EatsBrandProps) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <Image
        src="/Eats/Logo.png"
        alt=""
        aria-hidden="true"
        width={markSize}
        height={markSize}
        sizes={`${markSize}px`}
        priority={priority}
        className="shrink-0 object-contain"
      />
      {!compact ? (
        <span className={cn("truncate font-heading text-xl font-extrabold leading-none tracking-[-0.04em] text-foreground", wordmarkClassName)}>
          Eats<span className="text-primary">.</span>
        </span>
      ) : null}
    </span>
  );
}
