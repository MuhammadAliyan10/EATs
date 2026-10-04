"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CHANNEL_NAME, parseLogoutMessage, STORAGE_KEY, type LogoutScope } from "@/lib/auth/cross-tab-session";

function handleLogout(scope: LogoutScope, pathname: string, router: ReturnType<typeof useRouter>) {
  if (scope === "staff") {
    if (pathname.startsWith("/super-admin") || pathname.startsWith("/platform")) {
      router.replace("/platform/login");
    } else if (["/admin", "/kitchen", "/waiter", "/rider"].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
      router.replace("/admin/login");
    }
    return;
  }

  if (pathname === "/account" || pathname.startsWith("/account/")) {
    router.replace("/account/login");
  } else {
    // Public pages remain available, but refresh server-rendered account state.
    router.refresh();
  }
}

export function CrossTabSessionSync() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    const handledMessages = new Set<string>();
    const receive = (value: unknown) => {
      const message = parseLogoutMessage(value);
      if (!message || handledMessages.has(message.id)) return;
      handledMessages.add(message.id);
      if (handledMessages.size > 20) {
        const oldestId = handledMessages.values().next().value as string | undefined;
        if (oldestId) handledMessages.delete(oldestId);
      }
      queryClient.clear();
      handleLogout(message.scope, pathname, router);
    };

    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.addEventListener("message", (event: MessageEvent<unknown>) => receive(event.data));
    } catch {
      // The storage listener remains available as a fallback.
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try { receive(JSON.parse(event.newValue) as unknown); } catch { /* Ignore malformed cross-tab data. */ }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      channel?.close();
      window.removeEventListener("storage", onStorage);
    };
  }, [pathname, queryClient, router]);

  return null;
}
