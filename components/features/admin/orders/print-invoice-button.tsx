// components/features/admin/orders/print-invoice-button.tsx
"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, Banknote, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { markOrderPaidFromHistory } from "@/server/actions/order-history";
import type { ReceiptSettings, RestaurantInfo } from "@/server/actions/cms";
import { format } from "date-fns";
import { renderToStaticMarkup } from "react-dom/server";
import { ReceiptLayout, type ReceiptOrder } from "./receipt-layout";

// ─── Shared receipt print helper ──────────────────────────────────────────────
export function buildAndPrintFromData(
  order: ReceiptOrder,
  settings?: ReceiptSettings | null,
  restaurant?: RestaurantInfo | null,
) {
  const receiptHtml = renderToStaticMarkup(
    <ReceiptLayout order={order} settings={settings} restaurant={restaurant ?? null} />,
  );
  const html = `<!doctype html><html><head><meta charset="utf-8"/><meta name="color-scheme" content="light"/><title>Receipt ${order.id}</title></head><body>${receiptHtml}</body></html>`;

  const iframe = document.createElement("iframe");
  iframe.title = `Receipt ${order.id}`;
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.width = "80mm";
  iframe.style.height = "100vh";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const documentForPrint = iframe.contentWindow?.document;
  if (!documentForPrint) {
    iframe.remove();
    toast.error("Could not prepare the receipt for printing.");
    return;
  }
  documentForPrint.open();
  documentForPrint.write(html);
  documentForPrint.close();

  const printWindow = iframe.contentWindow;
  if (!printWindow) {
    iframe.remove();
    toast.error("Could not prepare the receipt for printing.");
    return;
  }

  const printStyles = documentForPrint.createElement("style");
  printStyles.textContent = `
    @page { size: 80mm 297mm; margin: 0; }
    *, *::before, *::after { box-sizing: border-box; }
    html, body { width: 80mm; margin: 0; padding: 0; background: #fff; color: #000; }
    body { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; line-height: 1.3; }
    .receipt-layout { width: 80mm !important; min-height: 0 !important; padding: 4mm !important; box-shadow: none !important; }
    .receipt-layout section { break-inside: avoid; }
    img { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  `;
  documentForPrint.head.append(printStyles);

  const stylesheetLinks = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]'));
  const loadStylesheet = (source: HTMLLinkElement) => new Promise<void>((resolve) => {
    const link = documentForPrint.createElement("link");
    link.rel = "stylesheet";
    link.href = source.href;
    if (source.media) link.media = source.media;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    documentForPrint.head.append(link);
    if (link.sheet) resolve();
  });

  const removeFrame = () => window.setTimeout(() => iframe.remove(), 60_000);
  printWindow.addEventListener("afterprint", () => iframe.remove(), { once: true });

  void (async () => {
    await Promise.race([
      Promise.all(stylesheetLinks.map(loadStylesheet)),
      new Promise<void>((resolve) => window.setTimeout(resolve, 3_000)),
    ]);
    const images = Array.from(documentForPrint.images);
    await Promise.race([
      Promise.all(images.map((image) => image.decode().catch(() => undefined))),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2_000)),
    ]);
    printWindow.focus();
    printWindow.print();
    removeFrame();
  })().catch(() => {
    iframe.remove();
    toast.error("Could not prepare the receipt for printing.");
  });
}

// ─── Mark as Paid button ──────────────────────────────────────────────────────
export function MarkOrderPaidButton({ orderId, paymentStatus }: { orderId: string; paymentStatus: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  if (paymentStatus !== "unpaid") return null;

  return (
    <Button
      variant="default"
      className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
      disabled={isPending}
      onClick={() => {
        startTransition(async () => {
          const res = await markOrderPaidFromHistory(orderId);
          if (res.success) {
            toast.success("Order marked as paid");
            router.refresh();
          } else {
            toast.error(res.error || "Failed to mark as paid");
          }
        });
      }}
    >
      {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />}
      Mark as Paid
    </Button>
  );
}

// ─── Print invoice button ─────────────────────────────────────────────────────
export function PrintInvoiceButton() {
  return (
    <Button
      variant="default"
      className="gap-2 print:hidden"
      onClick={() => window.print()}
    >
      <Printer className="w-4 h-4" />
      Print Receipt
    </Button>
  );
}

// ─── Kitchen Token (KOT) print – DO NOT MODIFY ────────────────────────────────
interface KitchenPrintItem {
  quantity: number;
  itemName: string;
  variantName?: string | null;
  selectedAddOns?: unknown;
  dealSelections?: { name: string }[] | null;
  specialInstructions?: string | null;
  roundNumber?: number | null;
}

interface KitchenPrintOrder {
  id: string;
  orderType: string;
  createdAt: Date | null;
  customerName?: string | null;
  tableNumber?: string | null;
  tableCategoryName?: string | null;
  deliveryNotes?: string | null;
  items: KitchenPrintItem[];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[character] ?? character);
}

function selectedAddOnNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((addOn) => typeof addOn === "object" && addOn !== null && "name" in addOn && typeof addOn.name === "string" ? [addOn.name] : []);
}

export function buildAndPrintKOTFromData(order: KitchenPrintOrder) {
  const isUpdated = order.items.some((item) => (item.roundNumber ?? 1) > 1);
  const isDineIn = order.orderType === "dine_in" || order.orderType === "dine-in";

  const itemsHtml = order.items.map((item) => {
    const addOns = selectedAddOnNames(item.selectedAddOns);
    const isDeal = item.itemName.includes("[DEAL]");
    const dealName = isDeal ? item.itemName.replace(/^\[DEAL\]\s*/, "") : null;
    const dealSelections = isDeal ? item.dealSelections ?? null : null;

    let html = `
      <div style="margin-bottom:8px;">
        <div style="display:flex;align-items:flex-start;">
          <div style="width:40px;font-size:24px;font-weight:900;text-align:left;">${item.quantity}x</div>
          <div style="flex:1;padding-left:8px;">
            <div style="font-weight:800;font-size:18px;margin-bottom:4px;">
              ${isUpdated ? `<span style="margin-right:4px;">[R${item.roundNumber || 1}]</span>` : ""}
              ${escapeHtml(isDeal ? dealName ?? "Deal" : item.itemName)}
              ${!isDeal && item.variantName && item.variantName !== "Deal" ? `<span style="font-weight:normal;font-size:14px;"> (${escapeHtml(item.variantName)})</span>` : ""}
            </div>`;

    if (dealSelections && dealSelections.length > 0) {
      html += `<div style="font-size:14px;color:#333;margin-bottom:4px;">`;
      dealSelections.forEach((selection) => { html += `<div style="font-weight:600;font-style:italic;">• ${escapeHtml(selection.name)}</div>`; });
      html += `</div>`;
    }
    if (!isDeal && addOns.length > 0) {
      html += `<div style="font-size:14px;color:#333;margin-bottom:4px;font-weight:600;font-style:italic;">+ ${addOns.map(escapeHtml).join(", ")}</div>`;
    }
    if (item.specialInstructions && !isDeal) {
      item.specialInstructions.split(" • ").forEach((instruction) => {
        html += `<div style="font-size:14px;font-weight:900;margin-top:2px;text-transform:uppercase;font-style:italic;">*** ${escapeHtml(instruction)}</div>`;
      });
    }
    html += `</div></div><div style="border-bottom:1px solid #000;margin-top:4px;"></div></div>`;
    return html;
  }).join("");

  const orderTypeTitle = escapeHtml(order.orderType.replace(/_/g, " ").toUpperCase());
  const dateStr = order.createdAt ? format(new Date(order.createdAt), "MM/dd/yyyy hh:mm a") : "N/A";
  const customerLine = `<div style="display:flex;"><span style="width:85px;">Customer</span><span style="text-transform:capitalize;font-weight:bold;">: ${escapeHtml(order.customerName || "Walk-in")}</span></div>`;
  const tableLine = isDineIn ? `<div style="display:flex;"><span style="width:85px;">Table No.</span><span style="font-weight:bold;">: ${escapeHtml(order.tableNumber || "N/A")} ${order.tableCategoryName ? `(${escapeHtml(order.tableCategoryName.toUpperCase())})` : ""}</span></div>` : "";
  const totalQty = order.items.reduce((sum, item) => sum + (item.quantity || 1), 0);

  const html = `<!DOCTYPE html><html><head><title>KOT ${order.id}</title><style>@page{margin:0;size:80mm 297mm} *{box-sizing:border-box;margin:0;padding:0}</style></head><body style="margin:0;padding:0;">
    <div style="width:80mm;margin:0;padding:8px;color:#000;background-color:#fff;font-family:'Courier New',Courier,monospace;font-size:14px;line-height:1.2;">
      <div style="text-align:center;font-weight:900;font-size:24px;text-transform:uppercase;letter-spacing:2px;margin-bottom:8px;">KOT</div>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:4px;font-size:13px;">
        <div style="display:flex;flex-direction:column;"><span style="font-weight:bold;font-size:16px;">#${escapeHtml(order.id.toUpperCase())}</span></div>
        <span>${dateStr}</span>
      </div>
      <div style="border-bottom:1px solid #000;margin-bottom:6px;"></div>
      <div style="text-align:center;font-size:20px;font-weight:900;margin-bottom:8px;text-transform:uppercase;">${orderTypeTitle} ${isUpdated ? "(Recall)" : ""}</div>
      <div style="font-size:13px;margin-bottom:8px;line-height:1.5;">${customerLine}${tableLine}</div>
      ${order.deliveryNotes ? `<div style="font-size:18px;font-weight:900;margin-bottom:8px;text-transform:uppercase;">${escapeHtml(order.deliveryNotes)}</div>` : ""}
      <div style="display:flex;justify-content:space-between;background-color:#ddd;color:#000;padding:6px 4px;font-size:14px;font-weight:bold;margin-bottom:6px;-webkit-print-color-adjust:exact;border-top:1px solid #000;border-bottom:1px solid #000;">
        <div style="width:40px;text-align:left;">Qty</div>
        <div style="flex:1;padding-left:8px;">Product</div>
      </div>
      <div style="margin:5px 0;">${itemsHtml}</div>
      <div style="display:flex;justify-content:flex-end;align-items:center;font-size:14px;margin-bottom:8px;padding-right:4px;">
        <span style="font-weight:bold;margin-right:8px;">Total Items :</span>
        <span style="font-weight:bold;width:40px;text-align:center;">${totalQty}</span>
      </div>
      <div style="border-bottom:1px solid #000;margin-top:8px;"></div>
    </div>
  </body></html>`;

  const iframe = document.createElement("iframe");
  iframe.style.display = "none";
  document.body.appendChild(iframe);
  iframe.contentWindow?.document.write(html);
  iframe.contentWindow?.document.close();
  iframe.contentWindow?.focus();
  setTimeout(() => {
    iframe.contentWindow?.print();
    setTimeout(() => document.body.removeChild(iframe), 500);
  }, 250);
}
