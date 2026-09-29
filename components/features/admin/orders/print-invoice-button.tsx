// components/features/admin/orders/print-invoice-button.tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, Banknote, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { markOrderPaidFromHistory } from "@/server/actions/order-history";
import { getReceiptSettings, type ReceiptSettings, type RestaurantInfo } from "@/server/actions/cms";
import { format } from "date-fns";

// ─── Shared receipt print helper ──────────────────────────────────────────────
export function buildAndPrintFromData(
  order: any,
  settings?: ReceiptSettings | null,
  restaurant?: RestaurantInfo | null,
) {
  const isDineIn  = order.orderType === "dine_in";
  const isUpdated = (order.items || []).some((i: any) => (i.roundNumber ?? 1) > 1);

  const cfg: ReceiptSettings = settings ?? {
    showLogo: true,
    showAddress: true,
    showCustomerDetails: true,
    showQrCode: false,
    showFooterText: true,
    customFooterText: "Thank you!",
    layoutOrder: ["header", "orderInfo", "customerInfo", "items", "totals", "footer"],
  };

  function formatPhone(phone: string | null | undefined): string {
    if (!phone) return "";
    let clean = phone.replace(/\D/g, "");
    if (clean.startsWith("92") && clean.length === 12) clean = "0" + clean.slice(2);
    if (clean.length === 11) return clean.slice(0, 4) + " " + clean.slice(4);
    return phone;
  }

  const isPaid = order.paymentStatus === "paid";
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  // ── Block renderers ──────────────────────────────────────────────────────────
  const blockHtml: Record<string, () => string> = {

    header: () => {
      const logoHtml = cfg.showLogo
        ? restaurant?.logoUrl
          ? `<img src="${restaurant.logoUrl}" alt="Logo" style="width:64px;height:64px;object-fit:contain;display:block;margin:0 auto 6px;filter:grayscale(1);" />`
          : `<img src="${origin}/slip/FullLogo.png" alt="Logo" style="width:80%;max-width:220px;display:block;margin:0 auto 8px;" />`
        : "";
      const nameHtml = `<div style="font-size:15px;font-weight:900;">${restaurant?.name || "Your Restaurant Name"}</div>`;
      const addrHtml = cfg.showAddress
        ? `<div style="font-size:11px;color:#000;margin-top:2px;">${restaurant?.location || "123 Main Street, City, Country"}</div>`
        : "";
      const phoneHtml = `<div style="font-size:11px;color:#000;">${formatPhone(restaurant?.phoneNumber) || "+92 300 1234567"}</div>`;
      return `<div style="text-align:center;">${logoHtml}${nameHtml}${addrHtml}${phoneHtml}</div>`;
    },

    orderInfo: () => {
      const tableDisplay = order.tableNumber
        ? (/^table/i.test(order.tableNumber) ? order.tableNumber : `Table ${order.tableNumber}`)
        : "Table N/A";
      const zoneDisplay = order.tableZone === "family" ? " (Family Hall)" : order.tableZone === "outdoor" ? " (Outdoor)" : "";
      return `<div>
        ${isDineIn ? `<div style="font-size:14px;font-weight:800;text-align:center;margin-bottom:4px;">${tableDisplay}${zoneDisplay}</div>` : ""}
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;">
          <span style="color:#000;">Order #</span><span style="font-weight:600;">#${order.id.split("-").pop()}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;">
          <span style="color:#000;">Date</span><span style="font-weight:600;">${format(order.createdAt || new Date(), "dd MMM yyyy, hh:mm a")}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;">
          <span style="color:#000;">Type</span><span style="font-weight:600;text-transform:capitalize;">${(order.orderType || "").replace(/_/g, " ")}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;">
          <span style="color:#000;">Payment</span><span style="font-weight:600;">${order.paymentMethod || "—"} · ${isPaid ? "PAID" : "UNPAID"}</span>
        </div>
      </div>`;
    },

    customerInfo: () => {
      if (!cfg.showCustomerDetails) return "";
      if (isDineIn) {
        return `<div style="font-size:12px;">
          <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
            <span style="color:#000;">Waiter</span><span style="font-weight:600;">${order.waiterName || order.waiter?.name || "—"}</span>
          </div>
        </div>`;
      }
      return `<div style="font-size:12px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
          <span style="color:#000;">Customer</span><span style="font-weight:600;">${order.customerName || "Customer"}</span>
        </div>
        ${order.customerPhone ? `<div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span style="color:#000;">Phone</span><span style="font-weight:600;">${formatPhone(order.customerPhone)}</span></div>` : ""}
        ${order.orderType === "delivery" && order.deliveryAddress ? `<div style="margin-top:2px;"><span style="color:#000;">Address: </span><span style="font-weight:600;">${order.deliveryAddress}</span></div>` : ""}
        ${order.deliveryNotes ? `<div style="font-style:italic;font-size:11px;margin-top:2px;color:#000;">Note: ${order.deliveryNotes}</div>` : ""}
      </div>`;
    },

    items: () => {
      const rows = (order.items || []).map((item: any) => {
        const addOns = Array.isArray(item.selectedAddOns) ? (item.selectedAddOns as { name: string }[]) : [];
        const isDeal = item.itemName.includes("[DEAL]");
        const dealName = isDeal ? item.itemName.replace(/^\[DEAL\]\s*/, "") : null;
        let dealSelections: { name: string }[] | null = null;
        if (isDeal && item.dealSelections) {
          try { dealSelections = typeof item.dealSelections === "string" ? JSON.parse(item.dealSelections) : item.dealSelections; } catch(_e){}
        }

        let html = `<div style="display:flex;justify-content:space-between;align-items:flex-start;font-size:12px;margin-bottom:4px;">
          <div style="display:flex;align-items:flex-start;flex:1;">
            <span style="font-weight:bold;font-size:13px;width:24px;flex-shrink:0;">${item.quantity}x</span>
            <div>
              <div style="font-weight:bold;">${isDeal ? dealName : item.itemName}</div>
              ${!isDeal && item.variantName && item.variantName !== "Deal" ? `<div style="font-size:11px;color:#000;margin-top:1px;">(${item.variantName})</div>` : ""}
            </div>
          </div>
          <div style="font-weight:bold;margin-left:8px;">${item.subtotal.toLocaleString()}</div>
        </div>`;

        if (dealSelections && dealSelections.length > 0) {
          html += `<div style="font-size:11px;color:#000;margin-left:22px;margin-bottom:2px;line-height:1.2;">${dealSelections.map(s => `• ${s.name}`).join("<br/>")}</div>`;
        }
        if (!isDeal && addOns.length > 0) {
          html += `<div style="font-size:11px;color:#000;margin-left:22px;margin-bottom:2px;">+ ${addOns.map((a) => a.name).join(", ")}</div>`;
        }
        if (item.specialInstructions && !isDeal) {
          html += `<div style="font-size:11px;font-style:italic;color:#000;margin-left:22px;margin-bottom:2px;">*** ${item.specialInstructions}</div>`;
        }
        return html;
      }).join("");

      return `<div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;font-size:12px;font-weight:bold;margin-bottom:6px;">
          <div style="width:40px;">Qty</div>
          <div style="flex:1;">Item</div>
          <div style="width:55px;text-align:right;">Total</div>
        </div>
        ${rows}
      </div>`;
    },

    totals: () => `<div>
      ${(order.deliveryFee ?? 0) > 0 ? `<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;"><span style="color:#000;">Delivery Fee</span><span style="font-weight:600;">Rs. ${order.deliveryFee.toLocaleString()}</span></div>` : ""}
      ${(order.discountAmount ?? 0) > 0 ? `<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;"><span style="color:#000;">Discount</span><span style="font-weight:600;">- Rs. ${order.discountAmount.toLocaleString()}</span></div>` : ""}
      <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:bold;margin-top:4px;">
        <span>Total</span><span>Rs. ${order.totalAmount.toLocaleString()}</span>
      </div>
    </div>`,

    footer: () => {
      if (!cfg.showQrCode && !cfg.showFooterText) return "";
      const qrHtml = cfg.showQrCode
        ? `<div style="width:80px;height:80px;border:2px solid #aaa;margin:0 auto 6px;display:grid;grid-template-columns:repeat(3,1fr);gap:2px;padding:5px;-webkit-print-color-adjust:exact;">
             ${[0,1,2,3,4,5,6,7,8].map(i => `<div style="background:${[0,2,4,6,8].includes(i) ? "#000" : "#ddd"};"></div>`).join("")}
           </div>`
        : "";
      const txtHtml = cfg.showFooterText && cfg.customFooterText
        ? `<div style="font-size:12px;font-style:italic;font-weight:600;">${cfg.customFooterText}</div>`
        : "";
      return `<div style="text-align:center;">${qrHtml}${txtHtml}</div>`;
    },
  };

  // ── Assemble blocks ──────────────────────────────────────────────────────────
  const rendered = cfg.layoutOrder
    .map((block) => blockHtml[block]?.() ?? "")
    .filter((s) => s.trim() !== "");

  const bodyHtml = rendered
    .map((s, i) =>
      i < rendered.length - 1
        ? `<div style="margin-bottom:12px;padding-bottom:12px;border-bottom:1px dashed #000;">${s}</div>`
        : `<div>${s}</div>`,
    )
    .join("");

  const html = `<!DOCTYPE html><html><head><title>Receipt ${order.id}</title><style>
    @page{margin:0;size:80mm 297mm}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:13px;width:80mm;padding:10px;color:#000;background:#fff;line-height:1.3;}
  </style></head><body>${bodyHtml}</body></html>`;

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

// ─── Mark as Paid button ──────────────────────────────────────────────────────
export function MarkOrderPaidButton({ orderId, paymentStatus }: { orderId: string; paymentStatus: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  if (paymentStatus === "paid") return null;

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
export function PrintInvoiceButton({ order }: { order?: any }) {
  const [isLoading, setIsLoading] = useState(false);

  const handlePrint = async () => {
    if (!order) { window.print(); return; }
    setIsLoading(true);
    try {
      const { data: settings, restaurant } = await getReceiptSettings();
      buildAndPrintFromData(order, settings, restaurant);
    } catch {
      buildAndPrintFromData(order);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Button
      variant="default"
      className="gap-2 print:hidden"
      disabled={isLoading}
      onClick={handlePrint}
    >
      {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
      Print Receipt
    </Button>
  );
}

// ─── Kitchen Token (KOT) print – DO NOT MODIFY ────────────────────────────────
export function buildAndPrintKOTFromData(order: any) {
  const isUpdated = (order.items || []).some((i: any) => (i.roundNumber ?? 1) > 1);
  const isDineIn = order.orderType === "dine_in" || order.orderType === "dine-in";

  const itemsHtml = (order.items || []).map((item: any) => {
    const addOns = Array.isArray(item.selectedAddOns)
      ? (item.selectedAddOns as { name: string }[]).map(a => a.name)
      : [];
    const isDeal = item.itemName.includes("[DEAL]");
    const dealName = isDeal ? item.itemName.replace(/^\[DEAL\]\s*/, "") : null;
    let dealSelections: { name: string }[] | null = null;
    if (isDeal && item.dealSelections) {
      try { dealSelections = typeof item.dealSelections === "string" ? JSON.parse(item.dealSelections) : item.dealSelections; } catch(_e){}
    }

    let html = `
      <div style="margin-bottom:8px;">
        <div style="display:flex;align-items:flex-start;">
          <div style="width:40px;font-size:24px;font-weight:900;text-align:left;">${item.quantity}x</div>
          <div style="flex:1;padding-left:8px;">
            <div style="font-weight:800;font-size:18px;margin-bottom:4px;">
              ${isUpdated ? `<span style="margin-right:4px;">[R${item.roundNumber || 1}]</span>` : ""}
              ${isDeal ? dealName : item.itemName}
              ${!isDeal && item.variantName && item.variantName !== "Deal" ? `<span style="font-weight:normal;font-size:14px;"> (${item.variantName})</span>` : ""}
            </div>`;

    if (dealSelections && dealSelections.length > 0) {
      html += `<div style="font-size:14px;color:#333;margin-bottom:4px;">`;
      dealSelections.forEach((sel) => { html += `<div style="font-weight:600;font-style:italic;">• ${sel.name}</div>`; });
      html += `</div>`;
    }
    if (!isDeal && addOns.length > 0) {
      html += `<div style="font-size:14px;color:#333;margin-bottom:4px;font-weight:600;font-style:italic;">+ ${addOns.join(", ")}</div>`;
    }
    if (item.specialInstructions && !isDeal) {
      item.specialInstructions.split(" • ").forEach((inst: string) => {
        html += `<div style="font-size:14px;font-weight:900;margin-top:2px;text-transform:uppercase;font-style:italic;">*** ${inst}</div>`;
      });
    }
    html += `</div></div><div style="border-bottom:1px solid #000;margin-top:4px;"></div></div>`;
    return html;
  }).join("");

  const orderTypeTitle = (order.orderType || "").replace(/_/g, " ").toUpperCase();
  const dateStr = order.createdAt ? format(new Date(order.createdAt), "MM/dd/yyyy hh:mm a") : "N/A";
  const customerLine = `<div style="display:flex;"><span style="width:85px;">Customer</span><span style="text-transform:capitalize;font-weight:bold;">: ${order.customerName || "Walk-in"}</span></div>`;
  const tableLine = isDineIn ? `<div style="display:flex;"><span style="width:85px;">Table No.</span><span style="font-weight:bold;">: ${order.tableNumber || "N/A"} ${order.tableZone ? `(${order.tableZone.toUpperCase()})` : ""}</span></div>` : "";
  const totalQty = (order.items || []).reduce((sum: number, item: any) => sum + (item.quantity || 1), 0);

  const html = `<!DOCTYPE html><html><head><title>KOT ${order.id}</title><style>@page{margin:0;size:80mm 297mm} *{box-sizing:border-box;margin:0;padding:0}</style></head><body style="margin:0;padding:0;">
    <div style="width:80mm;margin:0;padding:8px;color:#000;background-color:#fff;font-family:'Courier New',Courier,monospace;font-size:14px;line-height:1.2;">
      <div style="text-align:center;font-weight:900;font-size:24px;text-transform:uppercase;letter-spacing:2px;margin-bottom:8px;">KOT</div>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:4px;font-size:13px;">
        <div style="display:flex;flex-direction:column;"><span style="font-weight:bold;font-size:16px;">#${order.id?.toUpperCase()}</span></div>
        <span>${dateStr}</span>
      </div>
      <div style="border-bottom:1px solid #000;margin-bottom:6px;"></div>
      <div style="text-align:center;font-size:20px;font-weight:900;margin-bottom:8px;text-transform:uppercase;">${orderTypeTitle} ${isUpdated ? "(Recall)" : ""}</div>
      <div style="font-size:13px;margin-bottom:8px;line-height:1.5;">${customerLine}${tableLine}</div>
      ${order.deliveryNotes ? `<div style="font-size:18px;font-weight:900;margin-bottom:8px;text-transform:uppercase;">${order.deliveryNotes}</div>` : ""}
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
