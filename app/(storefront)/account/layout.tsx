import type { ReactNode } from "react";
import { CustomerAccountNavbar } from "@/components/storefront/layout/CustomerAccountNavbar";

export default function CustomerAccountLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CustomerAccountNavbar />
      <div className="flex-1">{children}</div>
    </>
  );
}
