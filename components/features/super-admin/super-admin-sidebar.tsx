"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { LogOut, Settings, Sun, Moon, Monitor, LayoutDashboard, Store, Wallet, Globe, Layers, Users, ChevronRight } from "lucide-react";
import { useTheme } from "next-themes";
import { logoutAdmin } from "@/server/actions/auth";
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

type NavItem = {
  title: string;
  url: string;
  icon: any;
  items?: { title: string; url: string; }[];
};

const superAdminNav: NavItem[] = [
  { 
    title: "Platform Overview", 
    url: "/super-admin", 
    icon: LayoutDashboard,
    items: [
      { title: "Executive Summary", url: "/super-admin" },
      { title: "Growth Analytics", url: "/super-admin/matrix" }
    ]
  },
  { 
    title: "Tenant Management", 
    url: "/super-admin/restaurants", 
    icon: Store,
    items: [
      { title: "Directory & Config", url: "/super-admin/restaurants" },
      { title: "Delivery Geofences", url: "/super-admin/restaurants/coverage" }
    ]
  },
  { 
    title: "Financial Ledger", 
    url: "/super-admin/finance", 
    icon: Wallet,
    items: [
      { title: "Platform Revenue", url: "/super-admin/finance" },
      { title: "Settlements", url: "/super-admin/finance/settlements" },
      { title: "Transaction History", url: "/super-admin/finance/history" }
    ]
  },
  { 
    title: "Content Management", 
    url: "/super-admin/cms", 
    icon: Layers,
    items: [
      { title: "Landing Pages", url: "/super-admin/cms" },
      { title: "Admin Portal UI", url: "/super-admin/cms/admin" },
      { title: "Consumer App UI", url: "/super-admin/cms/user" }
    ]
  },
  { 
    title: "Identity & Access", 
    url: "/super-admin/users", 
    icon: Users,
    items: [
      { title: "User Directory", url: "/super-admin/users" },
      { title: "Role Assignments", url: "/super-admin/users/visual" }
    ]
  },
  { title: "Platform Configuration", url: "/super-admin/settings", icon: Settings },
];

function CollapsibleNavItem({ item, pathname }: { item: NavItem, pathname: string }) {
  const isActive = pathname === item.url || (pathname.startsWith(item.url + "/") && item.url !== "/super-admin");
  const [isOpen, setIsOpen] = React.useState(isActive);

  // If the user navigates, we want to auto-open the relevant section
  React.useEffect(() => {
    if (isActive) setIsOpen(true);
  }, [isActive]);

  const activeClasses = isActive 
    ? "text-primary data-[active=true]:text-primary hover:text-primary bg-transparent" 
    : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent";

  if (!item.items || item.items.length === 0) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton 
          asChild 
          isActive={isActive}
          className={`font-medium transition-colors ${activeClasses}`}
        >
          <Link href={item.url} className="flex items-center gap-2.5 w-full">
            <div className="relative flex items-center justify-center">
              <item.icon className={isActive ? "w-4 h-4 text-primary" : "w-4 h-4"} />
            </div>
            <span className="truncate">{item.title}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton 
        onClick={() => setIsOpen(!isOpen)}
        isActive={isActive}
        className={`font-medium transition-colors justify-between cursor-pointer ${activeClasses}`}
      >
        <div className="flex items-center gap-2.5">
          <div className="relative flex items-center justify-center">
            <item.icon className={isActive ? "w-4 h-4 text-primary" : "w-4 h-4"} />
          </div>
          <span className="truncate">{item.title}</span>
        </div>
        <ChevronRight className={`w-4 h-4 transition-transform text-muted-foreground ${isOpen ? "rotate-90" : ""}`} />
      </SidebarMenuButton>
      
      {isOpen && (
        <SidebarMenuSub className="mt-1">
          {item.items.map((subItem) => {
            const isSubActive = pathname === subItem.url;
            return (
              <SidebarMenuSubItem key={subItem.title}>
                <SidebarMenuSubButton 
                  asChild 
                  isActive={isSubActive}
                  className={isSubActive ? "text-primary font-medium bg-transparent hover:text-primary" : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"}
                >
                  <Link href={subItem.url}>{subItem.title}</Link>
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
  const { setTheme } = useTheme();
  const { state } = useSidebar();
  
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="pt-5 pb-4 px-5 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center border-b border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <Link href="/super-admin" className="flex items-center justify-center gap-0.5 transition-opacity hover:opacity-90">
              {state === "collapsed" ? (
                <Globe className="w-8 h-8 rounded text-indigo-500" />
              ) : (
                <span className="font-heading font-black text-xl tracking-tight text-sidebar-foreground flex items-center gap-2">
                  <Globe className="w-6 h-6 text-indigo-500" />
                  God Mode<span className="text-primary">.</span>
                </span>
              )}
            </Link>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="absolute right-[-12px] top-4 z-50 hidden">
           <SidebarTrigger />
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 group-data-[collapsible=icon]:px-0">
        <SidebarGroup className="pt-3">
          <SidebarGroupLabel className="text-[11px] font-medium text-muted-foreground/70 px-3 mb-0.5 capitalize">
            Super Admin
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {superAdminNav.map((item) => (
                <CollapsibleNavItem key={item.title} item={item} pathname={pathname} />
              ))}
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
                      {session?.name ? session.name.split(" ").map(n => n[0]).join("").substring(0, 2).toUpperCase() : "SA"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight ml-1">
                    <span className="truncate font-semibold text-sm">{session?.name || "Super Admin"}</span>
                    <span className="truncate text-xs text-muted-foreground">{session?.email || "No email provided"}</span>
                  </div>
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-chevron-up w-4 h-4 text-muted-foreground"><path d="m18 15-6-6-6 6"/></svg>
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="right" align="end" className="w-[200px]">
                <DropdownMenuLabel>My Account</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/super-admin/settings" className="w-full cursor-pointer">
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
                
                <DropdownMenuItem 
                  className="text-destructive focus:text-destructive cursor-pointer"
                  onClick={async () => {
                    await logoutAdmin();
                    window.location.href = "/admin/login";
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
