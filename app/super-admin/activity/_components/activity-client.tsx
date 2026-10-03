"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getActivityFeed } from "@/server/actions/super-admin/activity";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDistanceToNow, format } from "date-fns";
import type { LucideIcon } from "lucide-react";
import { Activity, ChevronLeft, ChevronRight, Package, ShoppingBag, Users, Settings, Zap } from "lucide-react";

const ACTION_ICONS: Record<string, LucideIcon> = {
  "order":    ShoppingBag,
  "menu":     Package,
  "staff":    Users,
  "settings": Settings,
  "default":  Zap,
};

const ACTION_COLORS: Record<string, string> = {
  "approved":  "bg-emerald-100 text-emerald-700",
  "rejected":  "bg-red-100 text-red-700",
  "created":   "bg-indigo-100 text-indigo-700",
  "updated":   "bg-amber-100 text-amber-700",
  "deleted":   "bg-red-100 text-red-700",
  "voided":    "bg-rose-100 text-rose-700",
};

function getActionColor(action: string): string {
  const key = Object.keys(ACTION_COLORS).find(k => action.includes(k));
  return key ? ACTION_COLORS[key] : "bg-zinc-100 text-zinc-700";
}

function getIcon(targetType: string | null) {
  const key = Object.keys(ACTION_ICONS).find(k => (targetType ?? "").includes(k));
  return ACTION_ICONS[key ?? "default"];
}

export function ActivityClient() {
  const [days, setDays] = useState(7);
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "activity", days, page],
    queryFn: () => getActivityFeed({ days, page, pageSize: 30 }),
    staleTime: 60 * 1000, // 1 min — activity refreshes more often
    refetchInterval: 60 * 1000,
  });

  const totalPages = Math.ceil((data?.total ?? 0) / 30);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader
          heading="Activity Feed"
          description="Real-time log of all admin actions across every tenant on the platform."
        />
        <Select value={String(days)} onValueChange={v => { setDays(Number(v)); setPage(1); }}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="1">Last 24h</SelectItem>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <Card><CardContent className="p-4">
          <p className="text-xs text-zinc-500 font-medium">Total Actions</p>
          <p className="text-2xl font-bold">{isLoading ? "—" : data?.total}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs text-zinc-500 font-medium">Period</p>
          <p className="text-2xl font-bold">{days}d</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs text-zinc-500 font-medium">Refresh</p>
          <p className="text-sm font-medium text-emerald-600 mt-1">Every 60s</p>
        </CardContent></Card>
      </div>

      <Card>
        <div className="divide-y">
          {isLoading ? (
            Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="flex items-start gap-4 p-4">
                <Skeleton className="w-9 h-9 rounded-full shrink-0" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-64" />
                  <Skeleton className="h-3 w-40" />
                </div>
                <Skeleton className="h-4 w-20" />
              </div>
            ))
          ) : data?.logs.length === 0 ? (
            <div className="py-16 text-center text-zinc-400">
              <Activity className="w-8 h-8 mx-auto mb-2 opacity-40" />
              No activity in the last {days} day(s).
            </div>
          ) : (
            data?.logs.map(log => {
              const Icon = getIcon(log.targetType);
              return (
                <div key={log.id} className="flex items-start gap-4 p-4 hover:bg-zinc-50/50 transition-colors">
                  <div className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-zinc-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm text-zinc-900">{log.userName}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getActionColor(log.action)}`}>
                        {log.action}
                      </span>
                      {log.targetType && (
                        <span className="text-xs text-zinc-400">
                          {log.targetType} {log.targetId ? `#${log.targetId.slice(0, 8)}` : ""}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      <span className="text-zinc-500 font-medium">{log.restaurantName}</span>
                      {" · "}
                      <span className="capitalize">{log.userRole}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-zinc-400">
                      {log.createdAt ? formatDistanceToNow(new Date(log.createdAt), { addSuffix: true }) : "—"}
                    </p>
                    <p className="text-xs text-zinc-300 mt-0.5">
                      {log.createdAt ? format(new Date(log.createdAt), "HH:mm") : ""}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <p className="text-sm text-zinc-500">Page {page} of {totalPages}</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
