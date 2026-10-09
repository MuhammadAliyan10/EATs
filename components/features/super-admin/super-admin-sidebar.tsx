"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Building2,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  ClipboardList,
  FileClock,
  Flag,
  LayoutDashboard,
  LogOut,
  Map,
  MessageCircleWarning,
  Moon,
  Monitor,
  Settings,
  ShoppingBag,
  Store,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { logoutAdmin } from "@/server/actions/auth";
import { announceSessionLogout } from "@/lib/auth/cross-tab-session";
import { EatsBrand } from "@/components/branding/EatsBrand";
import type { SessionPayload } from "@/lib/auth/session";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarRail,
  SidebarTrigger,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type NavLink = { title: string; url: string; icon: LucideIcon };
type NavGroup = { title: string; icon: LucideIcon; items: NavLink[] };

const overviewItems: NavLink[] = [
  { title: "Overview", url: "/super-admin", icon: LayoutDashboard },
  { title: "Platform Analytics", url: "/super-admin/matrix", icon: TrendingUp },
  { title: "Traffic & Growth", url: "/super-admin/traffic", icon: Activity },
];

const superAdminNav: NavGroup[] = [
  {
    title: "Restaurants",
    icon: Store,
    items: [
      { title: "All Restaurants", url: "/super-admin/restaurants", icon: Store },
      { title: "Launch Readiness", url: "/super-admin/restaurants/launch-readiness", icon: ClipboardList },
      { title: "Cities", url: "/super-admin/restaurants/cities", icon: Building2 },
      { title: "Coverage", url: "/super-admin/restaurants/coverage", icon: Map },
    ],
  },
  {
    title: "Orders",
    icon: ShoppingBag,
    items: [{ title: "Platform Orders", url: "/super-admin/orders", icon: ShoppingBag }],
  },
  {
    title: "Finance",
    icon: Wallet,
    items: [
      { title: "Revenue", url: "/super-admin/finance", icon: CircleDollarSign },
      { title: "Billing", url: "/super-admin/finance/billing", icon: CreditCard },
      { title: "Settlements", url: "/super-admin/finance/settlements", icon: Wallet },
      // The current history route is a full transaction ledger, not payout-only history.
      { title: "History", url: "/super-admin/finance/history", icon: FileClock },
    ],
  },
  {
    title: "Users & Access",
    icon: Users,
    items: [{ title: "Users", url: "/super-admin/users", icon: Users }],
  },
  {
    title: "Operations",
    icon: Activity,
    items: [
      { title: "Activity Logs", url: "/super-admin/activity", icon: Activity },
      { title: "Failed Message Delivery", url: "/super-admin/operations/failed-message-delivery", icon: MessageCircleWarning },
      { title: "Review Moderation", url: "/super-admin/reviews", icon: Flag },
    ],
  },
  {
    title: "Content",
    icon: ClipboardList,
    items: [{ title: "Marketplace Content", url: "/super-admin/cms", icon: ClipboardList }],
  },
  {
    title: "Platform",
    icon: Settings,
    items: [{ title: "Platform Settings", url: "/super-admin/settings", icon: Settings }],
  },
];

const allNavItems = [...overviewItems, ...superAdminNav.flatMap(g => g.items)];

function getActiveUrl(pathname: string) {
  return allNavItems.reduce<NavLink | null>((best, item) => {
    if (pathname === item.url || pathname.startsWith(`${item.url}/`)) {
      if (!best || item.url.length > best.url.length) return item;
    }
    return best;
  }, null)?.url;
}

function GroupNavItem({ group, activeUrl, closeOnMobile }: { group: NavGroup; activeUrl: string | undefined; closeOnMobile: () => void }) {
  const active = group.items.some((item) => item.url === activeUrl);
  const [isOpen, setIsOpen] = React.useState(active);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        isActive={active}
        className={`font-medium justify-between transition-colors ${active ? "text-primary bg-transparent hover:text-primary" : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"}`}
        aria-expanded={isOpen}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <group.icon className={`size-4 shrink-0 ${active ? "text-primary" : ""}`} />
          <span className="truncate">{group.title}</span>
        </span>
        <ChevronRight className={`size-4 shrink-0 text-muted-foreground transition-transform group-data-[collapsible=icon]:hidden ${isOpen ? "rotate-90" : ""}`} />
      </SidebarMenuButton>
      {isOpen && (
        <SidebarMenuSub className="mt-1">
          {group.items.map((item) => {
            const itemActive = item.url === activeUrl;
            return (
              <SidebarMenuSubItem key={item.url}>
                <SidebarMenuSubButton
                  asChild
                  isActive={itemActive}
                  className={itemActive ? "text-primary font-medium bg-transparent hover:text-primary" : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"}
                >
                  <Link href={item.url} onClick={closeOnMobile}>
                    <item.icon className="size-4 shrink-0" />
                    <span className="truncate">{item.title}</span>
                  </Link>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            );
          })}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
}

export function SuperAdminSidebar({ session }: { session: SessionPayload | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setTheme } = useTheme();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => { if (isMobile) setOpenMobile(false); };
  
  const activeUrl = getActiveUrl(pathname);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="pt-5 pb-4 px-5 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center border-b border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <Link href="/super-admin" className="flex items-center justify-center gap-0.5 transition-opacity hover:opacity-90">
              <EatsBrand
                variant={state === "collapsed" ? "submark" : "secondary"}
                priority
                width={state === "collapsed" ? 40 : 88}
                height={state === "collapsed" ? 40 : 34}
              />
            </Link>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="absolute right-[-12px] top-4 z-50 hidden"><SidebarTrigger /></div>
      </SidebarHeader>

      <SidebarContent className="px-2 group-data-[collapsible=icon]:px-0">
        <SidebarGroup className="pt-3">
          <SidebarGroupLabel className="text-[11px] font-medium text-muted-foreground/70 px-3 mb-0.5 capitalize">
            Overview
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {overviewItems.map((item) => {
                const active = item.url === activeUrl;
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild isActive={active} className={`font-medium transition-colors ${active ? "text-primary bg-transparent hover:text-primary" : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"}`}>
                      <Link href={item.url} onClick={closeOnMobile} className="flex w-full items-center gap-2.5">
                        <item.icon className={`size-4 shrink-0 ${active ? "text-primary" : ""}`} />
                        <span className="truncate">{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="pt-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {superAdminNav.map((group) => <GroupNavItem key={group.title} group={group} activeUrl={activeUrl} closeOnMobile={closeOnMobile} />)}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-4 group-data-[collapsible=icon]:p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground hover:bg-muted/50 transition-colors">
                  <Avatar className="h-8 w-8 border shadow-sm">
                    <AvatarImage src="" alt={session?.name || "Super Admin"} />
                    <AvatarFallback className="bg-indigo-600 text-white font-bold text-xs">
                      {session?.name ? session.name.split(" ").map((n) => n[0]).join("").substring(0, 2).toUpperCase() : "SA"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight ml-1">
                    <span className="truncate font-semibold text-sm">{session?.name || "Super Admin"}</span>
                    <span className="truncate text-xs text-muted-foreground">{session?.email || "No email provided"}</span>
                  </div>
                  <ChevronRight className="size-4 -rotate-90 text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="right" align="end" className="w-[200px]">
                <DropdownMenuLabel>My Account</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/super-admin/settings" onClick={closeOnMobile} className="w-full cursor-pointer"><Settings className="mr-2 size-4" />Platform Settings</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Theme</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setTheme("light")} className="cursor-pointer"><Sun className="mr-2 size-4" />Light Mode</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("dark")} className="cursor-pointer"><Moon className="mr-2 size-4" />Dark Mode</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("system")} className="cursor-pointer"><Monitor className="mr-2 size-4" />System</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive cursor-pointer"
                  onClick={async () => {
                    await logoutAdmin();
                    announceSessionLogout("staff");
                    queryClient.clear();
                    router.replace("/platform/login");
                  }}
                >
                  <LogOut className="mr-2 size-4" />Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
