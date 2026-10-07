// components/features/admin/orders/print-invoice-button.tsx
"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, Banknote, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { markOrderPaidFromHistory } from "@/server/actions/order-history";
import type { ReceiptSettings, RestaurantInfo } from "@/server/actions/cms";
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

// ─── Kitchen Token (KOT) print ────────────────────────────────────────────────
interface KitchenPrintItem {
  quantity: number;
  itemName: string;
  roundNumber?: number | null;
  variantName?: string | null;
  selectedAddOns?: unknown;
  specialInstructions?: string | null;
  dealSelections?: unknown;
}

interface KitchenPrintOrder {
  id: string;
  orderType: string;
  createdAt: Date | null;
  tableNumber?: string | null;
  items: KitchenPrintItem[];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[character] ?? character);
}

export function buildAndPrintKOTFromData(order: KitchenPrintOrder) {
  const latestRound = Math.max(1, ...order.items.map((item) => item.roundNumber ?? 1));
  const tokenItems = order.items.filter((item) => (item.roundNumber ?? 1) === latestRound);

  const itemsHtml = tokenItems.map((item) => {
    const isDeal = item.itemName.includes("[DEAL]");
    const dealName = isDeal ? item.itemName.replace(/^\[DEAL\]\s*/, "") : null;
    const addOns = Array.isArray(item.selectedAddOns) ? item.selectedAddOns.flatMap((entry) =>
      typeof entry === "object" && entry !== null && "name" in entry && typeof entry.name === "string" ? [entry.name] : [],
    ) : [];
    const dealLines = Array.isArray(item.dealSelections) ? item.dealSelections.flatMap((entry) =>
      typeof entry === "object" && entry !== null && "name" in entry && typeof entry.name === "string" ? [entry.name] : [],
    ) : [];
    const note = item.specialInstructions && !item.specialInstructions.startsWith("[DEAL:") ? item.specialInstructions : null;
    const details = [
      item.variantName && item.variantName !== "Combo Deal" ? `<div class="kot-detail">${escapeHtml(item.variantName)}</div>` : "",
      ...dealLines.map((name) => `<div class="kot-detail">• ${escapeHtml(name)}</div>`),
      ...addOns.map((name) => `<div class="kot-detail">+ ${escapeHtml(name)}</div>`),
      note ? `<div class="kot-note">Note: ${escapeHtml(note)}</div>` : "",
    ].filter(Boolean).join("");
    return `<div class="kot-item">
      <div class="kot-quantity">${item.quantity}×</div>
      <div class="kot-item-content"><div class="kot-item-name">${escapeHtml(isDeal ? dealName ?? "Deal" : item.itemName)}</div>${details}</div>
    </div>`;
  }).join("");

  const normalizedOrderType = order.orderType.toLowerCase().replaceAll("_", "-");
  const isDineIn = normalizedOrderType === "dine-in";
  const orderTypeLabel = normalizedOrderType === "pickup" ? "PICKUP" : "DELIVERY";
  const tableNumber = order.tableNumber?.trim().replace(/^table(?=$|[\s#-])[\s#-]*/i, "").trim() || "N/A";
  const serviceLabel = isDineIn
    ? `<span class="kot-table-label">TABLE</span><strong class="kot-table-number">${escapeHtml(tableNumber)}</strong>`
    : `<strong>${orderTypeLabel}</strong>`;
  const time = order.createdAt ? new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }).format(new Date(order.createdAt)) : "";

  const html = `<!doctype html><html><head><meta charset="utf-8"/><meta name="color-scheme" content="light"/><title>KOT ${escapeHtml(order.id)}</title>
    <style>
      @page { size: 80mm 297mm; margin: 0; }
      *, *::before, *::after { box-sizing: border-box; }
      html, body { width: 80mm; min-height: 0; margin: 0; padding: 0; background: #fff; color: #000; }
      body { font: 12px/1.3 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      .kot { width: 80mm; padding: 4mm; }
      .kot-id { margin-bottom: 3mm; padding-bottom: 2mm; border-bottom: 1px dashed #777; text-align: center; font-size: 16px; line-height: 1.1; font-weight: 900; overflow-wrap: anywhere; }
      .kot-context { display: flex; align-items: baseline; justify-content: center; gap: 2mm; margin-bottom: 2mm; text-align: center; font-size: 12px; line-height: 1.1; font-weight: 800; }
      .kot-table-label { font-size: 10px; letter-spacing: .08em; }
      .kot-table-number { font-size: 15px; }
      .kot-items { padding-top: 1mm; }
      .kot-item { display: grid; grid-template-columns: 12mm minmax(0, 1fr); align-items: start; gap: 2mm; padding: 2mm 0; break-inside: avoid; }
      .kot-item + .kot-item { border-top: 1px dashed #aaa; }
      .kot-quantity { font-size: 22px; line-height: 1; font-weight: 900; }
      .kot-item-name { min-width: 0; font-size: 15px; line-height: 1.2; font-weight: 700; overflow-wrap: anywhere; }
      .kot-item-content { min-width: 0; overflow-wrap: anywhere; }
      .kot-detail { margin-top: 1mm; font-size: 12px; line-height: 1.2; overflow-wrap: anywhere; }
      .kot-note { margin-top: 1mm; font-size: 12px; line-height: 1.2; font-weight: 800; overflow-wrap: anywhere; }
      .kot-time { display: block; margin-top: 3mm; padding-top: 2mm; border-top: 1px dashed #777; text-align: right; font-size: 10px; line-height: 1; color: #333; }
    </style></head><body><main class="kot">
      <div class="kot-id">#${escapeHtml(order.id.toUpperCase())}</div>
      <div class="kot-context">${serviceLabel}</div>
      <section class="kot-items">${itemsHtml}</section>
      ${time ? `<time class="kot-time">${time}</time>` : ""}
    </main></body></html>`;

  const iframe = document.createElement("iframe");
  iframe.title = `Kitchen token ${order.id}`;
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.width = "80mm";
  iframe.style.height = "100vh";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const printDocument = iframe.contentWindow?.document;
  if (!printDocument) {
    iframe.remove();
    toast.error("Could not prepare the kitchen token for printing.");
    return;
  }
  printDocument.open();
  printDocument.write(html);
  printDocument.close();

  const printWindow = iframe.contentWindow;
  if (!printWindow) {
    iframe.remove();
    toast.error("Could not prepare the kitchen token for printing.");
    return;
  }
  printWindow.addEventListener("afterprint", () => iframe.remove(), { once: true });
  window.setTimeout(() => {
    printWindow.focus();
    printWindow.print();
    window.setTimeout(() => iframe.remove(), 60_000);
  }, 250);
}
