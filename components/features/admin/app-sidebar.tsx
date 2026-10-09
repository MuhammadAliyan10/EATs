"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Settings, Sun, Moon, Monitor } from "lucide-react";
import { useTheme } from "next-themes";
import { adminNavConfig } from "@/config/admin-nav";
import { useTenant } from "@/components/providers/tenant-provider";
import { logoutAdmin } from "@/server/actions/auth";
import { announceSessionLogout } from "@/lib/auth/cross-tab-session";
import { EatsBrand } from "@/components/branding/EatsBrand";
import { getLiveOrders } from "@/server/actions/live-orders";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  SidebarMenuBadge,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarRail,
  SidebarTrigger,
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

import type { NavItem } from "@/config/admin-nav";

const adminGroupLabels: Record<string, string> = {
  operations: "Operations",
  finance: "Finance",
  store: "Store",
  cms: "CMS",
  people: "People",
  profile: "Account",
  system: "Administration",
};

function CmsNavItem({ item, pathname, closeOnMobile }: { item: NavItem; pathname: string; closeOnMobile: () => void }) {
  const isActive = pathname === item.url || pathname.startsWith(item.url + "/");
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isActive}
        className={`font-medium transition-colors ${
          isActive
            ? "bg-primary/10 hover:bg-primary/15 text-primary data-[active=true]:bg-primary/10 data-[active=true]:text-primary"
            : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"
        }`}
      >
        <Link href={item.url} onClick={closeOnMobile} className="flex items-center gap-2.5 w-full">
          <div className="relative flex items-center justify-center">
            <item.icon className={isActive ? "w-4 h-4 text-primary" : "w-4 h-4"} />
          </div>
          <span className="truncate">{item.title}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ session }: { session: SessionPayload | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const { setTheme } = useTheme();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => { if (isMobile) setOpenMobile(false); };
  const { restaurantId } = useTenant();
  const queryClient = useQueryClient();
  
  // Reuse the same React Query cache that KanbanBoard already maintains.
  // No extra DB query — just reads the in-memory cache.
  const canReadOrders = session?.role === "admin" || (session?.role === "manager" && session.permissions.orders.read);
  const { data: liveOrdersResult } = useQuery({
    queryKey: ["live-orders", restaurantId],
    queryFn: async () => {
      const result = await getLiveOrders();
      if (!result.success) throw new Error(result.error || "Failed to load live orders.");
      return result;
    },
    staleTime: 15000,
    refetchIntervalInBackground: false,
    enabled: canReadOrders,
  });
  const pendingOrdersCount = (liveOrdersResult?.data ?? []).filter(
    (o) => o.status === "pending"
  ).length;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="pt-5 pb-4 px-5 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center border-b border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <Link href="/admin/dashboard" className="flex items-center justify-center gap-0.5 transition-opacity hover:opacity-90">
              <EatsBrand
                variant={state === "collapsed" ? "submark" : "secondary"}
                priority
                width={state === "collapsed" ? 40 : 88}
                height={state === "collapsed" ? 40 : 34}
                className={state === "collapsed" ? "justify-center" : ""}
              />
            </Link>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="absolute right-[-12px] top-4 z-50 hidden">
           <SidebarTrigger />
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 group-data-[collapsible=icon]:px-0">
        {Object.entries(adminNavConfig).map(([key, items]) => {
          const filteredItems = items.filter(item => {
            if (!session) return false;
            if (session.role === "admin") return true;
            if (item.permission) {
              const permKey = item.permission;
              if (permKey === "adminOnly") return false;

              // Map legacy permission strings to the new RBAC domain reads
              const pMap: Record<string, boolean> = {
                canViewFinance: session.permissions?.finance?.read ?? false,
                canManageMenu: session.permissions?.menu?.read ?? false,
                canManageCoupons: session.permissions?.coupons?.read ?? false,
                canViewInventory: session.permissions?.inventory?.read ?? false,
                canBroadcastWhatsapp: session.permissions?.whatsapp?.read ?? false,
                canManageStaff: session.permissions?.staff?.read ?? false,
                canReadOrders: session.permissions?.orders?.read ?? false,
              };
              
              return !!pMap[permKey];
            }
            return true;
          });

          if (filteredItems.length === 0) return null;

          return (
            <SidebarGroup key={key} className="pt-3">
              <SidebarGroupLabel className="text-[11px] font-medium text-muted-foreground/70 px-3 mb-0.5 uppercase tracking-wider">
                {adminGroupLabels[key] ?? key}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {filteredItems.map((item) => {
                    if (key === "cms") {
                      return <CmsNavItem key={item.title} item={item} pathname={pathname} closeOnMobile={closeOnMobile} />;
                    }
                    // Exact match for leaf routes to prevent parent/child bleeding
                    // e.g. /admin/orders should NOT activate when on /admin/orders/history
                    const hasChildren = items.some(
                      (other) => other.url !== item.url && other.url.startsWith(item.url + "/")
                    );
                    const targetUrl = item.url;
                    const isActive = pathname === targetUrl || (hasChildren ? false : pathname.startsWith(targetUrl + "/"));
                    return (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton 
                          asChild 
                          isActive={isActive}
                          className={`font-medium transition-colors ${
                            isActive 
                              ? "bg-primary/10 hover:bg-primary/15 text-primary data-[active=true]:bg-primary/10 data-[active=true]:text-primary" 
                              : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"
                          }`}
                        >
                          <Link href={targetUrl} onClick={closeOnMobile} className="flex items-center gap-2.5 w-full">
                            <div className="relative flex items-center justify-center">
                              <item.icon className={isActive ? "w-4 h-4 text-primary" : "w-4 h-4"} />
                              {item.url === "/admin/orders" && pendingOrdersCount > 0 && state === "collapsed" && (
                                <span className="absolute -top-1.5 -right-2 flex h-3.5 min-w-3.5 px-0.5 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-white z-10 shadow-sm border border-sidebar">
                                  {pendingOrdersCount}
                                </span>
                              )}
                            </div>
                            <span className="truncate">{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                        {item.url === "/admin/orders" ? (
                          pendingOrdersCount > 0 && (
                            <SidebarMenuBadge className="bg-primary !text-white px-1.5 py-0 text-[9px] font-bold">
                              {pendingOrdersCount}
                            </SidebarMenuBadge>
                          )
                        ) : item.badge ? (
                          <SidebarMenuBadge className="bg-primary !text-white px-1.5 py-0 text-[9px] font-bold">
                            {item.badge}
                          </SidebarMenuBadge>
                        ) : null}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="border-t p-4 group-data-[collapsible=icon]:p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground hover:bg-muted/50 transition-colors">
                  <Avatar className="h-8 w-8 border shadow-sm">
                    <AvatarImage src="" alt={session?.name || "User"} />
                    <AvatarFallback className="bg-slate-900 text-white font-bold text-xs">
                      {session?.name ? session.name.split(" ").map(n => n[0]).join("").substring(0, 2).toUpperCase() : "U"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight ml-1">
                    <span className="truncate font-semibold text-sm">{session?.name || "Unknown User"}</span>
                    <span className="truncate text-xs text-muted-foreground">{session?.email || "No email provided"}</span>
                  </div>
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-chevron-up w-4 h-4 text-muted-foreground"><path d="m18 15-6-6-6 6"/></svg>
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="right" align="end" className="w-[200px]">
                <DropdownMenuLabel>My Account</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/admin/settings" onClick={closeOnMobile} className="w-full cursor-pointer">
                    <Settings className="mr-2 h-4 w-4" />
                    Settings
                  </Link>
                </DropdownMenuItem>
                
                <DropdownMenuSeparator />
                
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Theme</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setTheme("light")} className="cursor-pointer">
                  <Sun className="mr-2 h-4 w-4" />
                  Light Mode
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("dark")} className="cursor-pointer">
                  <Moon className="mr-2 h-4 w-4" />
                  Dark Mode
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("system")} className="cursor-pointer">
                  <Monitor className="mr-2 h-4 w-4" />
                  System
                </DropdownMenuItem>
                
                <DropdownMenuSeparator />
                
                <div className="px-2 py-1.5">
                  <div className="flex items-center gap-2 border bg-muted/50 px-2 py-1.5">
                    <div className="h-2 w-2 bg-green-500 animate-pulse" />
                    <span className="text-xs font-medium text-muted-foreground">Store Online</span>
                  </div>
                </div>

                <DropdownMenuSeparator />

                <DropdownMenuItem 
                  className="text-destructive focus:text-destructive cursor-pointer"
                  onClick={async () => {
                    await logoutAdmin();
                    announceSessionLogout("staff");
                    queryClient.clear();
                    router.replace("/admin/login");
                  }}
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Log out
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
