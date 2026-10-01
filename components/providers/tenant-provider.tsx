"use client";

import { createContext, useContext, useMemo, ReactNode } from "react";

interface TenantContextType {
  restaurantId: string;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export function TenantProvider({
  children,
  restaurantId,
}: {
  children: ReactNode;
  restaurantId: string;
}) {
  const contextValue = useMemo<TenantContextType>(
    () => ({ restaurantId }),
    [restaurantId]
  );

  return (
    <TenantContext.Provider value={contextValue}>
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant(): TenantContextType {
  const context = useContext(TenantContext);
  if (context === undefined) {
    throw new Error("useTenant must be used within a TenantProvider");
  }
  return context;
}
