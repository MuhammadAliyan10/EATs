"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, UserRound } from "lucide-react";
import { logoutCustomer } from "@/server/actions/customer-auth";
import { announceSessionLogout } from "@/lib/auth/cross-tab-session";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function CustomerNavMenu({ fullName }: { fullName: string }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await logoutCustomer();
      announceSessionLogout("customer");
      setConfirmOpen(false);
      router.replace("/account/login");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Open your Eats account menu"
            className="size-11 rounded-full border-border/80 bg-background shadow-sm hover:border-primary/40 hover:bg-primary/5"
          >
            <UserRound className="size-5" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={10} className="w-60 rounded-xl p-1.5 shadow-lg">
          <DropdownMenuLabel className="px-3 py-2.5">
            <span className="block text-[10px] font-bold uppercase tracking-[.15em] text-muted-foreground">Signed in as</span>
            <span className="mt-1 block max-w-full truncate text-sm font-semibold text-foreground">{fullName}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="cursor-pointer rounded-lg px-3 py-2.5 text-sm">
            <Link href="/account/profile"><UserRound className="size-4" aria-hidden="true" />Profile</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="cursor-pointer rounded-lg px-3 py-2.5 text-sm">
            <Link href="/account">Your account</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            className="cursor-pointer rounded-lg px-3 py-2.5 text-sm"
            onSelect={() => {
              setMenuOpen(false);
              setConfirmOpen(true);
            }}
          >
            <LogOut className="size-4" aria-hidden="true" />Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out of Eats?</AlertDialogTitle>
            <AlertDialogDescription>You will need to sign in again to access your account.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                void signOut();
              }}
            >
              {pending ? "Signing out…" : "Sign out"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
