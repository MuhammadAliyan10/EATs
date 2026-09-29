// app/admin/cms/receipts/receipt-builder-client.tsx
"use client";

import { useTransition } from "react";
import { useForm } from "react-hook-form";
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
import { Separator } from "@/components/ui/separator";
import { updateReceiptSettings, type ReceiptSettings, type RestaurantInfo } from "@/server/actions/cms";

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

// ─── Live receipt preview ───────────────────────────────────────────────────────
function ReceiptPreview({ settings, restaurant }: { settings: ReceiptSettings; restaurant: RestaurantInfo | null }) {
  const activeBlocks = settings.layoutOrder.filter((block) => {
    if (block === "customerInfo" && !settings.showCustomerDetails) return false;
    if (block === "footer" && !settings.showQrCode && !settings.showFooterText) return false;
    return true;
  });

  const renderBlock = (block: string, isLast: boolean) => {
    const borderClass = isLast ? "" : "border-b border-dashed border-gray-300 pb-3 mb-3";

    switch (block) {
      case "header":
        return (
          <div key="header" className={`text-center ${borderClass}`}>
            {settings.showLogo && (
              restaurant?.logoUrl ? (
                <img src={restaurant.logoUrl} alt="Logo" className="w-12 h-12 object-contain mx-auto mb-2 grayscale" />
              ) : (
                <div className="w-12 h-12 bg-gray-200 rounded-full mx-auto mb-2 flex items-center justify-center text-gray-400 text-xs">
                  LOGO
                </div>
              )
            )}
            <p className="font-bold text-sm">{restaurant?.name || "Your Restaurant Name"}</p>
            {settings.showAddress && (
              <p className="text-[10px] text-gray-500 mt-0.5">{restaurant?.location || "123 Main Street, City, Country"}</p>
            )}
            <p className="text-[10px] text-gray-500">{restaurant?.phoneNumber || "+92 300 1234567"}</p>
          </div>
        );
      case "orderInfo":
        return (
          <div key="orderInfo" className={`space-y-0.5 ${borderClass}`}>
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-500">Order #</span><span className="font-medium">INV-0042</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-500">Date</span><span>28 Sep 2026, 11:30 PM</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-500">Type</span><span>Delivery</span>
            </div>
          </div>
        );
      case "customerInfo":
        return (
          <div key="customerInfo" className={`space-y-0.5 ${borderClass}`}>
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-500">Customer</span><span className="font-medium">Muhammad Aliyan</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-500">Phone</span><span>0302 6767428</span>
            </div>
            <div className="text-[11px]">
              <span className="text-gray-500">Address: </span>House 5, Street 1, Lahore
            </div>
          </div>
        );
      case "items":
        return (
          <div key="items" className={`space-y-1 ${borderClass}`}>
            {[
              { name: "Chicken Burger", qty: 2, price: "Rs. 600" },
              { name: "Fries (Large)", qty: 1, price: "Rs. 220" },
              { name: "Soft Drink",    qty: 2, price: "Rs. 160" },
            ].map((item) => (
              <div key={item.name} className="flex justify-between text-[11px] items-center">
                <span><span className="font-bold text-[12px]">{item.qty}x</span> {item.name}</span>
                <span className="font-medium">{item.price}</span>
              </div>
            ))}
          </div>
        );
      case "totals":
        return (
          <div key="totals" className={`space-y-0.5 ${borderClass}`}>
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-500">Subtotal</span><span>Rs. 980</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-500">Delivery</span><span>Rs. 80</span>
            </div>
            <div className="flex justify-between text-[12px] font-bold mt-1 pt-1 border-t border-dashed border-gray-300">
              <span>Total</span><span>Rs. 1,060</span>
            </div>
          </div>
        );
      case "footer":
        return (
          <div key="footer" className="text-center pt-1 space-y-2">
            {settings.showQrCode && (
              <div className="w-20 h-20 border-2 border-gray-300 mx-auto grid grid-cols-3 gap-px p-1">
                {Array.from({ length: 9 }).map((_, i) => (
                  <div key={i} className={`${[0,2,4,6,8].includes(i) ? "bg-gray-800" : "bg-gray-200"}`} />
                ))}
              </div>
            )}
            {settings.showFooterText && (
              <p className="text-[11px] font-medium italic text-gray-600">{settings.customFooterText}</p>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div
        className="bg-white text-black font-mono shadow-2xl relative"
        style={{
          width: "320px",
          minHeight: "200px",
          borderLeft: "1px solid #e5e5e5",
          borderRight: "1px solid #e5e5e5",
          padding: "20px 16px",
        }}
      >
        {/* Tear edge top */}
        <div className="absolute top-0 left-0 right-0 h-2 overflow-hidden">
          <div className="w-full border-t-2 border-dashed border-gray-300" />
        </div>

        <div className="flex flex-col">
          {activeBlocks.map((block, i) => renderBlock(block, i === activeBlocks.length - 1))}
        </div>

        {/* Tear edge bottom */}
        <div className="absolute bottom-0 left-0 right-0 h-2 overflow-hidden">
          <div className="w-full border-b-2 border-dashed border-gray-300" />
        </div>
      </div>
      <div className="w-[320px] h-4 bg-gradient-to-b from-gray-100 to-transparent" />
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

  const { register, watch, setValue } = useForm<ReceiptSettings>({
    defaultValues: initialSettings ?? DEFAULT_SETTINGS,
  });

  const settings = watch();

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
