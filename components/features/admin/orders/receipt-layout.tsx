import { format } from "date-fns";
import type { ReceiptSettings, RestaurantInfo } from "@/server/actions/cms";
export interface ReceiptItem {
  id: string;
  itemName: string;
  quantity: number;
  subtotal: number;
  variantName: string | null;
  selectedAddOns: unknown;
  specialInstructions: string | null;
  dealSelections: { name: string }[] | null;
}

export interface ReceiptOrder {
  id: string;
  createdAt: Date | null;
  orderType: string;
  paymentStatus: string;
  paymentMethod: string;
  tableNumber: string | null;
  waiterName: string | null;
  waiter?: { name: string | null } | null;
  customerName: string;
  customerPhone: string | null;
  deliveryAddress: string | null;
  deliveryNotes: string | null;
  items: ReceiptItem[];
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  totalAmount: number;
  couponCode?: string | null;
}

const defaultSettings: ReceiptSettings = {
  showLogo: true,
  showAddress: true,
  showCustomerDetails: true,
  showQrCode: false,
  showFooterText: true,
  customFooterText: "Thank you!",
  layoutOrder: ["header", "orderInfo", "customerInfo", "items", "totals", "footer"],
};

function addons(value: unknown): { name: string }[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is { name: string } =>
    typeof entry === "object" && entry !== null && "name" in entry && typeof entry.name === "string",
  );
}

export function ReceiptLayout({
  order,
  settings,
  restaurant,
  preview = false,
}: {
  order?: ReceiptOrder;
  settings?: ReceiptSettings | null;
  restaurant: RestaurantInfo | null;
  preview?: boolean;
}) {
  const config = settings ?? defaultSettings;
  const sampleDate = new Date("2026-09-28T18:30:00");
  const receiptId = order?.id ?? "INV-0042";
  const createdAt = order?.createdAt ?? sampleDate;
  const orderType = order?.orderType ?? "delivery";
  const isDineIn = orderType === "dine_in";
  const items = order?.items ?? [
    { id: "sample-burger", itemName: "Chicken Burger", quantity: 2, subtotal: 600, variantName: null, selectedAddOns: null, specialInstructions: null, dealSelections: null },
    { id: "sample-fries", itemName: "Fries (Large)", quantity: 1, subtotal: 220, variantName: null, selectedAddOns: null, specialInstructions: null, dealSelections: null },
    { id: "sample-drink", itemName: "Soft Drink", quantity: 2, subtotal: 160, variantName: null, selectedAddOns: null, specialInstructions: null, dealSelections: null },
  ];
  const subtotal = order?.subtotal ?? 980;
  const deliveryFee = order?.deliveryFee ?? 80;
  const discount = order?.discountAmount ?? 0;
  const total = order?.totalAmount ?? 1_060;
  const activeBlocks = config.layoutOrder.filter((block, index, blocks) =>
    ["header", "orderInfo", "customerInfo", "items", "totals", "footer"].includes(block) &&
    blocks.indexOf(block) === index &&
    (block !== "customerInfo" || config.showCustomerDetails) &&
    (block !== "footer" || config.showQrCode || config.showFooterText),
  );

  const row = (label: string, value: string | number | null | undefined) => (
    <div className="flex justify-between gap-2 text-[11px]" key={label}>
      <span className="text-gray-600">{label}</span><span className="text-right font-medium">{value || "—"}</span>
    </div>
  );

  const renderBlock = (block: string) => {
    switch (block) {
      case "header":
        return <div className="text-center" key={block}>
          {config.showLogo && (restaurant?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Print the restaurant's configured logo directly on thermal receipts.
            <img src={restaurant.logoUrl} alt="Restaurant logo" className="mx-auto mb-2 h-12 w-12 object-contain grayscale" />
          ) : <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-gray-200 text-[9px] text-gray-500">LOGO</div>)}
          <p className="text-sm font-bold">{restaurant?.name || "Your Restaurant Name"}</p>
          {config.showAddress && <p className="mt-0.5 text-[10px] text-gray-600">{restaurant?.location || "123 Main Street, City, Country"}</p>}
          {restaurant?.phoneNumber && <p className="text-[10px] text-gray-600">{restaurant.phoneNumber}</p>}
        </div>;
      case "orderInfo":
        return <div className="space-y-0.5" key={block}>
          {isDineIn && row("Table", order?.tableNumber ? `Table ${order.tableNumber}` : "Table N/A")}
          {row("Order #", order ? `#${order.id.slice(-6).toUpperCase()}` : receiptId)}
          {row("Date", format(new Date(createdAt), "dd MMM yyyy, hh:mm a"))}
          {row("Type", orderType.replace(/_/g, " ").toUpperCase())}
          {row("Payment", `${order?.paymentMethod ?? "COD"} · ${(order?.paymentStatus ?? "unpaid").toUpperCase()}`)}
        </div>;
      case "customerInfo":
        return <div className="space-y-0.5 text-[11px]" key={block}>
          {isDineIn ? row("Waiter", order?.waiterName || order?.waiter?.name || "—") : <>
            {row("Customer", order?.customerName ?? "Muhammad Aliyan")}
            {row("Phone", order?.customerPhone ?? "0302 6767428")}
            {orderType === "delivery" && <p className="text-[11px]"><span className="text-gray-600">Address: </span>{order?.deliveryAddress ?? "House 5, Street 1, Lahore"}</p>}
            {order?.deliveryNotes && <p className="text-[10px] italic">Note: {order.deliveryNotes}</p>}
          </>}
        </div>;
      case "items":
        return <div className="space-y-2" key={block}>
          <div className="flex justify-between border-b border-dashed border-gray-300 pb-1 text-[10px] font-bold"><span>Qty · Item</span><span>Total</span></div>
          {items.map((item) => <div key={item.id} className="text-[11px]">
            <div className="flex justify-between gap-2"><span><b>{item.quantity}×</b> {item.itemName.replace(/^\[DEAL\]\s*/, "")}{item.variantName && <span className="block pl-5 text-[10px]">{item.variantName}</span>}</span><b className="shrink-0">Rs. {item.subtotal.toLocaleString()}</b></div>
            {addons(item.selectedAddOns).length > 0 && <p className="pl-5 text-[10px]">+ {addons(item.selectedAddOns).map((addon) => addon.name).join(", ")}</p>}
            {item.dealSelections?.map((selection, index) => <p className="pl-5 text-[10px]" key={`${item.id}-deal-${index}`}>• {selection.name}</p>)}
            {item.specialInstructions && !item.itemName.startsWith("[DEAL]") && <p className="pl-5 text-[10px] italic">Note: {item.specialInstructions}</p>}
          </div>)}
        </div>;
      case "totals":
        return <div className="space-y-0.5" key={block}>
          {row("Subtotal", `Rs. ${subtotal.toLocaleString()}`)}
          {deliveryFee > 0 && row("Delivery", `Rs. ${deliveryFee.toLocaleString()}`)}
          {discount > 0 && row(order?.couponCode ? `Discount (${order.couponCode})` : "Discount", `- Rs. ${discount.toLocaleString()}`)}
          <div className="mt-1 flex justify-between border-t border-dashed border-gray-400 pt-1 text-xs font-bold"><span>Total</span><span>Rs. {total.toLocaleString()}</span></div>
        </div>;
      case "footer":
        return <div className="space-y-2 text-center" key={block}>
          {config.showQrCode && <div className="mx-auto grid h-20 w-20 grid-cols-3 gap-px border-2 border-gray-300 p-1" aria-label="QR code placeholder">{Array.from({ length: 9 }, (_, index) => <div key={index} className={[0, 2, 4, 6, 8].includes(index) ? "bg-gray-800" : "bg-gray-200"} />)}</div>}
          {config.showFooterText && config.customFooterText && <p className="text-[11px] font-medium italic">{config.customFooterText}</p>}
        </div>;
      default: return null;
    }
  };

  return <div className={`receipt-layout flex w-full flex-col bg-white px-4 py-5 font-mono text-black ${preview ? "relative min-h-[200px] shadow-2xl" : ""}`}>
    {activeBlocks.map((block, index) => <section key={block} className={index < activeBlocks.length - 1 ? "mb-3 border-b border-dashed border-gray-300 pb-3" : ""}>{renderBlock(block)}</section>)}
  </div>;
}
