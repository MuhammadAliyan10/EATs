"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutCustomer } from "@/server/actions/customer-auth";
import { announceSessionLogout } from "@/lib/auth/cross-tab-session";

export function CustomerSignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await logoutCustomer();
      announceSessionLogout("customer");
      router.replace("/account/login");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return <Button type="button" variant="outline" onClick={() => void signOut()} disabled={pending}>
    <LogOut className="mr-2 size-4" aria-hidden="true" />{pending ? "Signing out…" : "Sign out"}
  </Button>;
}
