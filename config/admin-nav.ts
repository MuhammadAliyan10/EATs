// config/admin-nav.ts
import {
  LayoutDashboard,
  ShoppingBag,
  UtensilsCrossed,
  Bike,
  FolderTree,
  Users,
  Settings,
  History,
  Contact,
  TrendingUp,
  ChartNoAxesCombined,
  Tag,
  Ticket,
  Megaphone,
  Activity,
  Package,
  Calculator,
  AlertCircle,
  Archive,
  Store,
  UserCircle,
  Printer,
  MessageSquareText,
  Armchair,
} from "lucide-react";

import React from 'react';

export type NavItem = {
  title: string;
  url: string;
  icon: React.ElementType;
  permission?: "adminOnly" | "canReadOrders" | "canViewFinance" | "canManageMenu" | "canManageCoupons" | "canViewInventory" | "canBroadcastWhatsapp" | "canManageStaff";
  badge?: string;
};

export const adminNavConfig: Record<string, NavItem[]> = {
  operations: [
    { title: "Dashboard", url: "/admin/dashboard", icon: LayoutDashboard },
    { title: "Growth Analytics", url: "/admin/analytics", icon: ChartNoAxesCombined, permission: "adminOnly" },
    { title: "Live Orders", url: "/admin/orders", icon: ShoppingBag, permission: "canReadOrders" },
    { title: "Order History", url: "/admin/orders/history", icon: History, permission: "canReadOrders" },
    { title: "Exceptions Log", url: "/admin/orders/exceptions", icon: AlertCircle, permission: "canReadOrders" },
  ],
  finance: [
    { title: "Finance", url: "/admin/finance", icon: TrendingUp, permission: "canViewFinance" },
    { title: "Daily Register", url: "/admin/finance/register", icon: Calculator, permission: "canViewFinance" },
    { title: "Register History", url: "/admin/finance/history", icon: Archive, permission: "canViewFinance" },
  ],
  store: [
    { title: "Tables", url: "/admin/tables", icon: Armchair, permission: "adminOnly" },
    { title: "Menu Items", url: "/admin/menu", icon: UtensilsCrossed, permission: "canManageMenu" },
    { title: "Categories", url: "/admin/categories", icon: FolderTree, permission: "canManageMenu" },
    { title: "Deals", url: "/admin/deals", icon: Tag, permission: "canManageMenu" },
    { title: "Coupons", url: "/admin/coupons", icon: Ticket, permission: "canManageCoupons" },
    { title: "Inventory", url: "/admin/inventory", icon: Package, permission: "canViewInventory" },
  ],
  cms: [
    { title: "Receipts", url: "/admin/cms/receipts", icon: Printer, permission: "adminOnly" },
  ],
  people: [
    { title: "Customers", url: "/admin/customers", icon: Contact, permission: "canManageStaff" },
    { title: "Customer Feedback", url: "/admin/reviews", icon: MessageSquareText, permission: "canManageMenu" },
    { title: "CRM Outbox", url: "/admin/outbox", icon: Megaphone, permission: "canBroadcastWhatsapp" },
    { title: "Riders", url: "/admin/riders", icon: Bike, permission: "canManageStaff" },
    { title: "Staff", url: "/admin/staff", icon: Users, permission: "canManageStaff" },
  ],
  profile: [
    { title: "Restaurant Profile", url: "/admin/accounts/restaurant", icon: Store, permission: "adminOnly" },
    { title: "Admin Profile", url: "/admin/accounts/profile", icon: UserCircle, permission: "adminOnly" },
  ],
  system: [
    { title: "Settings", url: "/admin/settings", icon: Settings, permission: "adminOnly" },
    { title: "Activity Log", url: "/admin/activity", icon: Activity, permission: "adminOnly" },
  ],
};
