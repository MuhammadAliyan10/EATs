"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { logoutStaff } from "@/server/actions/auth";
import { announceSessionLogout } from "@/lib/auth/cross-tab-session";

export function StaffSignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await logoutStaff();
      announceSessionLogout("staff");
      router.replace("/admin/login");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return <button type="button" onClick={() => void signOut()} disabled={pending} className="flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60">
    <LogOut className="size-3.5" aria-hidden="true" />{pending ? "Signing out…" : "Sign out"}
  </button>;
}
