"use client";

export type LogoutScope = "staff" | "customer";

const CHANNEL_NAME = "eats-session-events";
const STORAGE_KEY = "eats-session-logout";

/** Notify other same-origin tabs that this browser session was signed out. */
export function announceSessionLogout(scope: LogoutScope): void {
  if (typeof window === "undefined") return;

  const message = {
    type: "logout",
    scope,
    at: Date.now(),
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
  } as const;
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage(message);
    channel.close();
  } catch {
    // The storage event below supports browsers without BroadcastChannel.
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(message));
  } catch {
    // Cross-tab messaging is best-effort; server-side session checks remain authoritative.
  }
}

export function parseLogoutMessage(value: unknown): { scope: LogoutScope; id: string } | null {
  if (typeof value !== "object" || value === null) return null;
  const message = value as { type?: unknown; scope?: unknown; id?: unknown };
  if (message.type !== "logout") return null;
  if ((message.scope !== "staff" && message.scope !== "customer") || typeof message.id !== "string") return null;
  return { scope: message.scope, id: message.id };
}

export { CHANNEL_NAME, STORAGE_KEY };
