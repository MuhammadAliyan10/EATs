"use client";

import { usePathname } from "next/navigation";
import { Download, Share, Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISSED_KEY = "eats:pwa-install-dismissed-until";
const DISMISS_DAYS = 30;

function isInstallPromptDismissed() {
  try {
    return Number(window.localStorage.getItem(DISMISSED_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

function rememberDismissal() {
  try {
    window.localStorage.setItem(
      DISMISSED_KEY,
      String(Date.now() + DISMISS_DAYS * 24 * 60 * 60 * 1000),
    );
  } catch {
    // The prompt can still be dismissed for the current page if storage is unavailable.
  }
}

export function PwaInstallPrompt() {
  const pathname = usePathname();
  const deferredPrompt = useRef<InstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [canInstallNatively, setCanInstallNatively] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    const userAgent = window.navigator.userAgent;
    const showTimer = window.setTimeout(() => {
      const isStandalone = window.matchMedia("(display-mode: standalone)").matches
        || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
      if (!isStandalone && !isInstallPromptDismissed()) {
        setIsIos(/iPad|iPhone|iPod/.test(userAgent) || (userAgent.includes("Mac") && navigator.maxTouchPoints > 1));
        setVisible(true);
      }
    }, 0);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredPrompt.current = event as InstallPromptEvent;
      setCanInstallNatively(true);
    };
    const handleInstalled = () => {
      deferredPrompt.current = null;
      setCanInstallNatively(false);
      setVisible(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.clearTimeout(showTimer);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, [pathname]);

  const dismiss = () => {
    rememberDismissal();
    setVisible(false);
  };

  const install = async () => {
    const installEvent = deferredPrompt.current;
    if (!installEvent) {
      setShowInstructions((value) => !value);
      return;
    }

    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    deferredPrompt.current = null;
    setCanInstallNatively(false);
    if (choice.outcome === "accepted") setVisible(false);
    else setShowInstructions(true);
  };

  const isRestrictedArea = /^\/(admin|super-admin|platform|kitchen|rider|waiter|partner)(\/|$)/.test(pathname);
  if (!visible || isRestrictedArea) return null;

  return (
    <aside
      aria-label="Install Eats"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-[60] mx-auto max-w-md rounded-2xl border border-orange-200 bg-white p-4 text-stone-950 shadow-[0_18px_55px_rgba(41,22,12,0.2)] sm:inset-x-auto sm:bottom-6 sm:right-6 sm:mx-0"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#fff0eb] text-[#ff5733]">
          <Smartphone aria-hidden="true" className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Keep Eats close</p>
          <p className="mt-0.5 text-sm leading-5 text-stone-600">Add Eats to your home screen for quick access to local food and deals.</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install suggestion"
          className="-mr-1 -mt-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => void install()}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff5733] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#ed4928] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff5733] focus-visible:ring-offset-2"
      >
        {canInstallNatively ? <Download aria-hidden="true" className="size-4" /> : <Share aria-hidden="true" className="size-4" />}
        {canInstallNatively ? "Install Eats" : showInstructions ? "Hide instructions" : "How to install"}
      </button>

      {showInstructions && (
        <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2.5 text-xs leading-5 text-stone-600">
          {isIos
            ? "To install on iPhone or iPad, open this page in Safari, tap Share, then choose Add to Home Screen."
            : "In Chrome, open the ⋮ menu and choose Install app or Add to Home screen. The option may appear after you’ve used the page for a little while."}
        </p>
      )}
    </aside>
  );
}
