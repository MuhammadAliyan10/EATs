"use client";

import { createContext, useContext, useMemo, ReactNode } from "react";

import { useParams } from "next/navigation";

interface TenantContextType {
  restaurantId: string;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export function TenantProvider({
  children,
}: {
  children: ReactNode;
}) {
  const params = useParams();
  const restaurantId = params.restaurantId as string || "";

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
