import type { ReactNode } from "react";
import type { Metadata } from "next";
import { CustomerAccountNavbar } from "@/components/storefront/layout/CustomerAccountNavbar";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function CustomerAccountLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CustomerAccountNavbar />
      <div className="flex-1">{children}</div>
    </>
  );
}
