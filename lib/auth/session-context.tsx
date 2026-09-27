"use client";

import { createContext, useContext, useMemo } from "react";
import type { SessionPayload } from "./session";

const SessionContext = createContext<SessionPayload | null>(null);

export function SessionProvider({ 
  session, 
  children 
}: { 
  session: SessionPayload | null, 
  children: React.ReactNode 
}) {
  // session comes from the server — it's a stable serialized value.
  // useMemo ensures the context reference only changes when session data changes,
  // preventing the entire subtree from re-rendering on parent re-renders.
  const value = useMemo(() => session, [session]);
  return (
    <SessionContext.Provider value={value}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
