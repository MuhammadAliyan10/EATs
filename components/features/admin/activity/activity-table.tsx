"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import type { ActivityLogEntry } from "@/server/actions/activity";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { formatCurrency } from "@/lib/utils";

const ACTION_COLORS: Record<string, string> = {
  ORDER_CREATED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400",
  STAFF_UPDATED: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  MENU_UPDATED: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
  STATUS_CHANGED: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
};

const DETAIL_LABELS: Record<string, string> = {
  addedCount: "Items added",
  categoryName: "Category",
  changedFields: "Changed",
  delayReason: "Reason",
  deliveryFee: "Delivery fee",
  discountAmount: "Discount",
  etaMinutes: "ETA",
  isActive: "Access",
  itemCount: "Items",
  minutes: "Duration",
  name: "Name",
  newStatus: "Status",
  newTableName: "New table",
  previousDiscountAmount: "Previous discount",
  previousRiderName: "Previous rider",
  previousSubtotal: "Previous subtotal",
  previousTableName: "Previous table",
  reason: "Reason",
  removedCount: "Items removed",
  resultingDiscountAmount: "New discount",
  resultingSubtotal: "New subtotal",
  riderName: "Rider",
  role: "Role",
  source: "Source",
  subtotal: "Subtotal",
  tableName: "Table",
  tableNumber: "Table",
  totalAmount: "Total",
  until: "Until",
};

function humanize(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replaceAll(".", " · ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function detailLabel(key: string) {
  return DETAIL_LABELS[key] ?? humanize(key);
}

function formatDetailValue(key: string, value: unknown): string | null {
  if (/^(?:id|.*Id|.*token|.*secret|.*key)$/i.test(key) || /^(actor|changedBy)/i.test(key)) return null;
  if (value == null || value === "") return null;
  if (typeof value === "boolean") return value ? "Enabled" : "Disabled";
  if (Array.isArray(value)) {
    const items = value.map((item) => typeof item === "string" ? humanize(item) : null).filter(Boolean);
    return items.length ? items.join(", ") : value.length ? `${value.length} items` : null;
  }
  if (typeof value === "object") return null;
  if (typeof value === "number") {
    if (/(amount|subtotal|fee|discount|total)/i.test(key)) return formatCurrency(value);
    if (/minutes$/i.test(key)) return `${value} min`;
    return value.toLocaleString();
  }
  if (typeof value === "string") {
    if (/^(newStatus|status|role|source|access)$/i.test(key)) return humanize(value);
    if (/^(until)$/i.test(key) && !Number.isNaN(Date.parse(value))) {
      return new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
    }
    return value;
  }
  return String(value);
}

function getActivityDetails(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return [];
  const leaves: Array<{ key: string; path: string; value: unknown }> = [];
  const collect = (record: Record<string, unknown>, parent = "", depth = 0) => {
    for (const [key, value] of Object.entries(record)) {
      const path = parent ? `${parent}.${key}` : key;
      if (value && typeof value === "object" && !Array.isArray(value) && depth < 2) {
        collect(value as Record<string, unknown>, path, depth + 1);
      } else {
        leaves.push({ key, path, value });
      }
    }
  };
  collect(metadata as Record<string, unknown>);
  return leaves
    .map(({ key, path, value }) => ({ label: path === key ? detailLabel(key) : humanize(path), value: formatDetailValue(key, value) }))
    .filter((entry): entry is { label: string; value: string } => Boolean(entry.value));
}

function getActionLabel(action: string) {
  return action.includes(".") || action.includes("_") ? humanize(action) : action;
}

export function ActivityTable({ 
  data, 
  pagination 
}: { 
  data: ActivityLogEntry[]; 
  pagination: { total: number; pageCount: number; currentPage: number; perPage: number; } 
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", newPage.toString());
    router.push(`?${params.toString()}`);
  };

  return (
    <div className="space-y-4">
      <div className="border bg-card text-card-foreground shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead>Timestamp</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Entity</TableHead>
              <TableHead>Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((log) => (
              <TableRow key={log.id}>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                  {log.createdAt ? format(new Date(log.createdAt), "MMM d, yyyy HH:mm:ss") : "Unknown"}
                </TableCell>
                <TableCell className="font-medium">
                  {log.userName || "System / Guest"}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary" className={ACTION_COLORS[log.action] || "bg-zinc-100 text-zinc-800"}>
                    {getActionLabel(log.action)}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm font-mono text-muted-foreground">
                  {log.targetType ? humanize(log.targetType) : "—"} {log.targetId && <span className="opacity-50">#{log.targetId.slice(-6)}</span>}
                </TableCell>
                <TableCell className="max-w-[360px] text-xs">
                  {(() => {
                    const details = getActivityDetails(log.metadata);
                    if (!details.length) return <span className="text-muted-foreground">—</span>;
                    return (
                      <div className="line-clamp-2" title={details.map(({ label, value }) => `${label}: ${value}`).join(" · ")}>
                        {details.slice(0, 4).map(({ label, value }) => (
                          <span key={label} className="mr-3 inline-block"><span className="text-muted-foreground">{label}:</span> {value}</span>
                        ))}
                        {details.length > 4 && <span className="text-muted-foreground">+{details.length - 4} more</span>}
                      </div>
                    );
                  })()}
                </TableCell>
              </TableRow>
            ))}
            {data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center">
                  No activity logs found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {pagination.pageCount > 1 && (
        <div className="flex items-center justify-between px-2">
          <p className="text-sm text-muted-foreground">
            Showing {((pagination.currentPage - 1) * pagination.perPage) + 1} to {Math.min(pagination.currentPage * pagination.perPage, pagination.total)} of {pagination.total} entries
          </p>
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(pagination.currentPage - 1)}
              disabled={pagination.currentPage <= 1}
            >
              <ChevronLeft className="w-4 h-4 mr-1" /> Previous
            </Button>
            <div className="text-sm font-medium px-2">
              Page {pagination.currentPage} of {pagination.pageCount}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(pagination.currentPage + 1)}
              disabled={pagination.currentPage >= pagination.pageCount}
            >
              Next <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
