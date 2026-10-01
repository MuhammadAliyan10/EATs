"use client";

import Link from "next/link";
import { ArrowLeft, Check, CircleAlert } from "lucide-react";
import { getManagedRestaurant } from "@/server/actions/super-admin/restaurants";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Props = { data: NonNullable<Awaited<ReturnType<typeof getManagedRestaurant>>> };
const groups = [
  ["profile", "Business identity"], ["admins", "Admin access"], ["capabilities", "Capabilities"],
  ["menu", "Menu orderability"], ["fulfillment", "Fulfillment & hours"], ["tables", "Dine-in & QR"],
  ["payments", "Payments"], ["commercial", "Commercial configuration"],
] as const;
const tabFor: Record<string, string> = { profile: "profile", admins: "admins", capabilities: "capabilities", menu: "profile", fulfillment: "fulfillment", tables: "fulfillment", payments: "payments", commercial: "commercial" };

export function ReadinessReview({ data }: Props) {
  const { restaurant: r, readiness } = data;
  const checks = readiness.checks;
  return <div className="space-y-5">
    <Button asChild size="sm" variant="ghost"><Link href="/super-admin/restaurants/launch-readiness"><ArrowLeft className="mr-2 size-4" />Launch Readiness</Link></Button>
    <PageHeader heading={r.name} description={`${r.citySlug} · /${r.slug}`} />
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-4">
      <Badge variant={readiness.status === "ready" ? "outline" : "destructive"} className={readiness.status === "ready" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : readiness.status === "warning" ? "border-amber-300 bg-amber-50 text-amber-900" : ""}>{readiness.status.toUpperCase()}</Badge>
      <Badge variant={r.isActive ? "default" : "outline"} className={r.isActive ? "bg-emerald-700 text-white" : ""}>{r.isActive ? readiness.status === "blocked" ? "Active · Blocked" : "Active" : "Draft / inactive"}</Badge>
      <Badge variant="secondary" className="capitalize">{readiness.model}</Badge>
      <span className="ml-auto text-sm text-muted-foreground">{readiness.blockers.length} blockers · {readiness.warnings.length} warnings</span>
    </div>
    {readiness.status === "blocked" && !r.isActive && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">Activation is disabled until all blockers below are fixed. Warnings do not prevent activation.</div>}
    <div className="grid gap-4 lg:grid-cols-2">{groups.map(([target, title]) => {
      const section = checks.filter((check) => check.target === target);
      if (!section.length) return null;
      return <Card key={target} className="rounded-lg">
        <CardHeader className="flex flex-row items-center justify-between"><CardTitle className="text-base">{title}</CardTitle><Button asChild size="sm" variant="outline"><Link href={`/super-admin/restaurants/${r.id}?tab=${tabFor[target]}`}>Fix section</Link></Button></CardHeader>
        <CardContent className="space-y-3">{section.map((item) => <div key={item.code} className="flex gap-3 border-t pt-3 first:border-0 first:pt-0">
          {item.severity === "blocker" ? <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600" /> : item.severity === "warning" ? <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" /> : <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />}
          <div><div className="flex flex-wrap items-center gap-2 text-sm font-medium">{item.title}<Badge variant="outline" className={item.severity === "blocker" ? "border-red-300 text-red-700" : item.severity === "warning" ? "border-amber-300 text-amber-800" : "border-emerald-300 text-emerald-700"}>{item.severity ?? "Pass"}</Badge></div><p className="mt-1 text-xs text-muted-foreground">{item.description}</p></div>
        </div>)}</CardContent>
      </Card>;
    })}</div>
  </div>;
}
