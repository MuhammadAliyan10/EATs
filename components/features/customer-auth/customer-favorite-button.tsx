"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { readAnonymousDiscoveryProfile, readAnonymousFavoriteSnapshot, toggleAnonymousFavorite, writeAnonymousDiscoveryProfile } from "@/lib/customer/anonymous-profile";
import { setCustomerFavorite } from "@/server/actions/customer-discovery";

export function CustomerFavoriteButton({ kind, id, label, inline = false }: { kind: "restaurant" | "item"; id: string; label: string; inline?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [accountFavoriteOverride, setAccountFavoriteOverride] = useState<boolean | null>(null);
  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener("storage", notify);
    window.addEventListener("eats:anonymous-favorites", notify);
    return () => { window.removeEventListener("storage", notify); window.removeEventListener("eats:anonymous-favorites", notify); };
  }, []);
  const getSnapshot = useCallback(() => readAnonymousFavoriteSnapshot(kind, id), [id, kind]);
  const anonymousFavorited = useSyncExternalStore(subscribe, getSnapshot, () => false);
  const favorited = accountFavoriteOverride ?? anonymousFavorited;

  async function changeFavorite() {
    if (busy) return;
    const next = !favorited; setBusy(true);
    try {
      const result = await setCustomerFavorite(kind, id, next);
      if (result.success) {
        // Account favorites stay server-authoritative; never copy them into the
        // transferable anonymous cache where a later account could inherit them.
        setAccountFavoriteOverride(result.favorited);
        toast.success(result.favorited ? "Saved to favorites." : "Removed from favorites.");
      } else if ("unauthenticated" in result && result.unauthenticated) {
        try {
          const profile = readAnonymousDiscoveryProfile();
          writeAnonymousDiscoveryProfile(toggleAnonymousFavorite(profile, kind, id));
          window.dispatchEvent(new Event("eats:anonymous-favorites"));
          toast.success(next ? "Saved on this device. Sign in to sync it." : "Removed from this device.");
        } catch { toast.error("Favorites are unavailable in this browser."); }
      } else toast.error(result.error);
    } catch {
      toast.error("Could not update favorites. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return <Button type="button" size="icon" variant="secondary" aria-label={`${favorited ? "Remove" : "Save"} ${label} ${favorited ? "from" : "to"} favorites`} aria-pressed={favorited} disabled={busy} onClick={(event) => { event.preventDefault(); event.stopPropagation(); void changeFavorite(); }} className={inline ? "relative z-10 size-9 shrink-0 rounded-full bg-background shadow-sm hover:bg-muted" : "absolute right-2 top-2 z-10 size-9 rounded-full bg-background/95 shadow-sm hover:bg-background"}><Heart className={`size-4 ${favorited ? "fill-primary text-primary" : "text-foreground"}`} aria-hidden="true" /></Button>;
}
