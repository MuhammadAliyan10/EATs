// app/admin/cms/receipts/receipt-builder-client.tsx
"use client";

import { useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Loader2, Save, Store, QrCode, User, ShoppingBag, Receipt, Hash } from "lucide-react";

import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { updateReceiptSettings, type ReceiptSettings, type RestaurantInfo } from "@/server/actions/cms";
import { ReceiptLayout } from "@/components/features/admin/orders/receipt-layout";

// ─── Block metadata ────────────────────────────────────────────────────────────
const BLOCK_META: Record<string, { label: string; icon: React.ElementType; description: string }> = {
  header:       { label: "Header",        icon: Store,      description: "Logo, restaurant name, address" },
  orderInfo:    { label: "Order Info",    icon: Hash,       description: "Order ID, date, type, table" },
  customerInfo: { label: "Customer Info", icon: User,       description: "Customer name, phone, delivery address" },
  items:        { label: "Items",         icon: ShoppingBag,description: "Ordered items, quantities, prices" },
  totals:       { label: "Totals",        icon: Receipt,    description: "Subtotal, tax, discount, grand total" },
  footer:       { label: "Footer",        icon: QrCode,     description: "QR code, custom footer text" },
};

const DEFAULT_SETTINGS: ReceiptSettings = {
  showLogo: true,
  showAddress: true,
  showCustomerDetails: true,
  showQrCode: true,
  showFooterText: true,
  customFooterText: "Thank you!",
  layoutOrder: ["header", "orderInfo", "customerInfo", "items", "totals", "footer"],
};

// ─── Sortable block row ─────────────────────────────────────────────────────────
function SortableBlock({ id }: { id: string }) {
  const meta = BLOCK_META[id];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : undefined,
  };

  const Icon = meta?.icon ?? Receipt;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-3 bg-card border border-border rounded px-3 py-2.5 select-none shadow-sm"
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab text-muted-foreground hover:text-foreground transition-colors"
        aria-label={`Drag ${meta?.label}`}
      >
        <GripVertical className="w-4 h-4" />
      </button>
      <Icon className="w-4 h-4 text-primary shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{meta?.label}</p>
        <p className="text-[11px] text-muted-foreground truncate">{meta?.description}</p>
      </div>
    </div>
  );
}

// ─── Live preview uses the exact component used by printed receipts ─────────────
function ReceiptPreview({ settings, restaurant }: { settings: ReceiptSettings; restaurant: RestaurantInfo | null }) {
  return (
    <div className="flex flex-col items-center">
      <div className="w-[320px]"><ReceiptLayout settings={settings} restaurant={restaurant} preview /></div>
      <div className="h-4 w-[320px] bg-gradient-to-b from-gray-100 to-transparent" />
    </div>
  );
}

// ─── Main client component ──────────────────────────────────────────────────────
export function ReceiptBuilderClient({
  initialSettings,
  restaurant,
}: {
  initialSettings: ReceiptSettings | null;
  restaurant: RestaurantInfo | null;
}) {
  const [isPending, startTransition] = useTransition();

  const { register, setValue, control } = useForm<ReceiptSettings>({
    defaultValues: initialSettings ?? DEFAULT_SETTINGS,
  });

  const watchedSettings = useWatch({ control });
  const settings: ReceiptSettings = {
    showLogo: watchedSettings?.showLogo ?? initialSettings?.showLogo ?? DEFAULT_SETTINGS.showLogo,
    showAddress: watchedSettings?.showAddress ?? initialSettings?.showAddress ?? DEFAULT_SETTINGS.showAddress,
    showCustomerDetails: watchedSettings?.showCustomerDetails ?? initialSettings?.showCustomerDetails ?? DEFAULT_SETTINGS.showCustomerDetails,
    showQrCode: watchedSettings?.showQrCode ?? initialSettings?.showQrCode ?? DEFAULT_SETTINGS.showQrCode,
    showFooterText: watchedSettings?.showFooterText ?? initialSettings?.showFooterText ?? DEFAULT_SETTINGS.showFooterText,
    customFooterText: watchedSettings?.customFooterText ?? initialSettings?.customFooterText ?? DEFAULT_SETTINGS.customFooterText,
    layoutOrder: watchedSettings?.layoutOrder ?? initialSettings?.layoutOrder ?? DEFAULT_SETTINGS.layoutOrder,
  };

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = settings.layoutOrder.indexOf(active.id as string);
    const newIndex = settings.layoutOrder.indexOf(over.id as string);
    setValue("layoutOrder", arrayMove(settings.layoutOrder, oldIndex, newIndex));
  };

  const handleSave = () => {
    startTransition(async () => {
      const res = await updateReceiptSettings(settings);
      if (res.success) toast.success("Receipt layout saved successfully");
      else toast.error(res.error ?? "Failed to save");
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* ── Left Pane: Controls ── */}
      <div className="space-y-5">
        {/* Toggles */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Content Toggles</CardTitle>
            <CardDescription>Show or hide sections on the receipt.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {(
              [
                { field: "showLogo",            label: "Show Logo" },
                { field: "showAddress",         label: "Show Address" },
                { field: "showCustomerDetails", label: "Show Customer Details" },
                { field: "showQrCode",          label: "Show QR Code" },
                { field: "showFooterText",      label: "Show Footer Text" },
              ] as const
            ).map(({ field, label }) => (
              <div key={field} className="flex items-center justify-between">
                <Label htmlFor={field} className="text-sm font-medium cursor-pointer">
                  {label}
                </Label>
                <Switch
                  id={field}
                  checked={settings[field]}
                  onCheckedChange={(val) => setValue(field, val)}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Footer Text */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Footer Message</CardTitle>
            <CardDescription>Custom text printed at the bottom of every receipt.</CardDescription>
          </CardHeader>
          <CardContent>
            <Textarea
              {...register("customFooterText")}
              rows={2}
              placeholder="e.g. Thank you for your order!"
              className="resize-none"
            />
          </CardContent>
        </Card>

        {/* DnD Block Ordering */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Layout Order</CardTitle>
            <CardDescription>Drag blocks to reorder how they appear on the receipt.</CardDescription>
          </CardHeader>
          <CardContent>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={settings.layoutOrder}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {settings.layoutOrder.map((id) => (
                    <SortableBlock key={id} id={id} />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </CardContent>
        </Card>

        {/* Save Button */}
        <Button onClick={handleSave} disabled={isPending} className="w-full h-11 gap-2">
          {isPending ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
          ) : (
            <><Save className="w-4 h-4" /> Save Receipt Layout</>
          )}
        </Button>
      </div>

      {/* ── Right Pane: Live Preview ── */}
      <div className="lg:sticky lg:top-6">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Live Preview</p>
          <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">80mm Thermal</span>
        </div>
        <div className="overflow-x-auto">
          <ReceiptPreview settings={settings} restaurant={restaurant} />
        </div>
      </div>
    </div>
  );
}
