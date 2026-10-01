import { KanbanSkeleton } from "@/components/features/admin/orders/kanban-board";

export default function OrdersLoading() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-4 flex items-center justify-between">
        <div className="space-y-2"><div className="h-8 w-36 animate-pulse bg-muted" /><div className="h-4 w-64 animate-pulse bg-muted" /></div>
        <div className="h-9 w-28 animate-pulse bg-muted" />
      </div>
      <KanbanSkeleton columns={["pending", "approved", "preparing", "ready_for_pickup", "out_for_delivery", "delayed", "delivered"]} />
    </div>
  );
}
