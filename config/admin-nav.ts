// config/admin-nav.ts
import {
  LayoutDashboard,
  ShoppingBag,
  UtensilsCrossed,
  FolderTree,
  Bike,
  Users,
  Settings,
  History,
  Contact,
  TrendingUp,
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
  Layers,
  MessageSquareText,
} from "lucide-react";

import React from 'react';

export type NavItem = {
  title: string;
  url: string;
  icon: React.ElementType;
  permission?: string;
  badge?: string;
};

export const adminNavConfig: Record<string, NavItem[]> = {
  operations: [
    { title: "Dashboard", url: "/admin/dashboard", icon: LayoutDashboard },
    { title: "Live Orders", url: "/admin/orders", icon: ShoppingBag },
    { title: "Order History", url: "/admin/orders/history", icon: History },
    { title: "Exceptions Log", url: "/admin/orders/exceptions", icon: AlertCircle },
  ],
  finance: [
    { title: "Finance", url: "/admin/finance", icon: TrendingUp, permission: "canViewFinance" },
    { title: "Daily Register", url: "/admin/finance/register", icon: Calculator, permission: "canViewFinance" },
    { title: "Register History", url: "/admin/finance/history", icon: Archive, permission: "canViewFinance" },
  ],
  store: [
    { title: "Menu Items", url: "/admin/menu", icon: UtensilsCrossed, permission: "canManageMenu" },
    { title: "Categories", url: "/admin/categories", icon: FolderTree, permission: "canManageMenu" },
    { title: "Deals", url: "/admin/deals", icon: Tag, permission: "canManageMenu" },
    { title: "Inventory", url: "/admin/inventory", icon: Package, permission: "canViewInventory" },
  ],
  cms: [
    { title: "Receipts", url: "/admin/cms/receipts", icon: Printer, permission: "adminOnly" },
  ],
  people: [
    { title: "Customers", url: "/admin/customers", icon: Contact },
    { title: "Customer Feedback", url: "/admin/reviews", icon: MessageSquareText, permission: "canManageMenu" },
    { title: "CRM Outbox", url: "/admin/outbox", icon: Megaphone, permission: "canBroadcastWhatsapp" },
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
