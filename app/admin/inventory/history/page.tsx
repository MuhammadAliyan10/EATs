import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getInventoryTransactions } from "@/server/actions/inventory";

export const metadata: Metadata = { title: "Inventory Movement History" };
export const dynamic = "force-dynamic";

export default async function InventoryHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const params = await searchParams;
  const requested = Number(params.page);
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, 100_000) : 1;
  const result = await getInventoryTransactions({ page, pageSize: 25 });
  const rows = result.success ? result.data : [];
  const currentPage = result.success ? result.page : page;
  const pages = result.success ? Math.max(1, Math.ceil(result.total / 25)) : 1;
  const pageHref = (value: number) => value > 1 ? `/admin/inventory/history?page=${value}` : "/admin/inventory/history";

  return <div className="space-y-6">
    <div className="flex items-start justify-between gap-4">
      <PageHeader heading="Inventory Movement History" description="Auditable record of stock changes and invoice imports." />
      <Link href="/admin/inventory"><Button variant="outline">Back to inventory</Button></Link>
    </div>
    <div className="rounded-md border bg-card">
      <Table>
        <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Item</TableHead><TableHead>Movement</TableHead><TableHead>Quantity change</TableHead><TableHead>Unit cost</TableHead><TableHead>Reference</TableHead></TableRow></TableHeader>
        <TableBody>
          {rows.length ? rows.map((row) => <TableRow key={row.id}>
            <TableCell>{row.createdAt.toLocaleString()}</TableCell><TableCell className="font-medium">{row.itemNameSnapshot}</TableCell>
            <TableCell className="capitalize">{row.type}</TableCell>
            <TableCell className={row.quantityDelta < 0 ? "text-destructive" : "text-emerald-700"}>{row.quantityDelta > 0 ? "+" : ""}{row.quantityDelta} {row.unitSnapshot}</TableCell>
            <TableCell>Rs. {row.unitCost.toLocaleString()}</TableCell><TableCell className="max-w-[240px] truncate">{row.referenceId || "—"}</TableCell>
          </TableRow>) : <TableRow><TableCell colSpan={6} className="h-24 text-center text-muted-foreground">{result.success ? "No stock movements recorded." : result.error}</TableCell></TableRow>}
        </TableBody>
      </Table>
    </div>
    {result.success && <div className="flex items-center justify-between text-sm text-muted-foreground">
      <span>Showing {result.total === 0 ? 0 : (currentPage - 1) * 25 + 1}–{Math.min(currentPage * 25, result.total)} of {result.total} movements</span>
      <div className="flex items-center gap-2">
        <Link href={pageHref(currentPage - 1)}><Button size="sm" variant="outline" disabled={currentPage <= 1}>Previous</Button></Link>
        <span>Page {currentPage} of {pages}</span>
        <Link href={pageHref(currentPage + 1)}><Button size="sm" variant="outline" disabled={currentPage >= pages}>Next</Button></Link>
      </div>
    </div>}
  </div>;
}
