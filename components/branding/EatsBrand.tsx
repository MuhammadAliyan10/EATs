import Image from "next/image";
import { cn } from "@/lib/utils";

type EatsLogoVariant = "primary" | "secondary" | "submark" | "legacy";

interface EatsBrandProps {
  variant?: EatsLogoVariant;
  compact?: boolean;
  className?: string;
  wordmarkClassName?: string;
  markSize?: number;
  width?: number;
  height?: number;
  priority?: boolean;
  alignVisibleStart?: boolean;
}

const logoAssets = {
  primary: { src: "/Logos/PrimaryLogo.png", width: 1448, height: 1086 },
  secondary: { src: "/Logos/SecondaryLogo.png", width: 1254, height: 1254 },
  submark: { src: "/Logos/Submark.png", width: 1254, height: 1254 },
} as const;

/** Renders an official Eats logo asset. The legacy variant is retained for protected customer navigation. */
export function EatsBrand({
  variant = "legacy",
  compact = false,
  className,
  wordmarkClassName,
  markSize = 32,
  width,
  height,
  priority = false,
  alignVisibleStart = false,
}: EatsBrandProps) {
  if (variant === "legacy") {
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

  const asset = logoAssets[variant];
  const imageWidth = width ?? (variant === "primary" ? 160 : markSize);
  const imageHeight = height ?? (variant === "primary" ? 120 : markSize);

  if (variant === "secondary" && imageWidth > imageHeight) {
    // The supplied square asset has transparent horizontal clearspace. Scale it
    // slightly inside this clipped landscape frame so the wordmark reads at its
    // intended size without trimming any of the artwork.
    const imageSize = Math.min(
      Math.round(imageWidth * 1.23),
      Math.floor(imageHeight / (326 / 1254)),
    );

    return (
      <span
        className={cn("relative inline-block shrink-0 overflow-hidden", className)}
        style={{ width: imageWidth, height: imageHeight }}
      >
        <Image
          src={asset.src}
          alt="Eats"
          width={imageSize}
          height={imageSize}
          sizes={`${imageSize}px`}
          priority={priority}
          className="absolute top-1/2 object-contain"
          style={{
            left: alignVisibleStart ? -(imageSize * (234 / 1254)) : "50%",
            transform: alignVisibleStart ? "translateY(-50%)" : "translate(-50%, -50%)",
          }}
        />
      </span>
    );
  }

  return (
    <Image
      src={asset.src}
      alt="Eats"
      width={imageWidth}
      height={imageHeight}
      sizes={`${imageWidth}px`}
      priority={priority}
      className={cn("shrink-0 object-contain", className)}
    />
  );
}
