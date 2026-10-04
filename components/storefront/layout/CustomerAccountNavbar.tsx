"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { EatsBrand } from "@/components/branding/EatsBrand";
import { CustomerSignOutButton } from "@/components/features/customer-auth/customer-signout-button";
import { Button } from "@/components/ui/button";

export function CustomerAccountNavbar() {
  const router = useRouter();
  const pathname = usePathname();
  const showSignOut = !["/account/login", "/account/signup", "/account/reset-password"].includes(pathname);

  function goBack() {
    if (window.history.length > 1) router.back();
    else router.push("/");
  }

  return (
    <header className="sticky top-0 z-50 border-b border-border/70 bg-background/95 shadow-sm backdrop-blur-sm">
      <div className="mx-auto grid h-16 w-full max-w-7xl grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center px-4 sm:px-6 lg:px-8">
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Go back" onClick={goBack}>
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Button>
        <Link href="/" aria-label="Eats home" className="justify-self-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <EatsBrand priority markSize={30} />
        </Link>
        {showSignOut ? <CustomerSignOutButton /> : <span aria-hidden="true" className="size-11" />}
      </div>
    </header>
  );
}
