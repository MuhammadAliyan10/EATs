import { format, parseISO } from "date-fns";
import type { DailyRevenue, FinancialStats } from "@/server/actions/finance";

interface PrintableLedgerProps {
  dailyRevenue: DailyRevenue[];
  stats: FinancialStats;
  from?: string;
  to?: string;
}

const rs = (amount: number) => `Rs ${amount.toLocaleString("en-PK")}`;

function AmountRow({ label, amount, strong = false }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div className={`finance-ledger-row${strong ? " finance-ledger-row-strong" : ""}`}>
      <span>{label}</span>
      <span>{rs(amount)}</span>
    </div>
  );
}

export function PrintableLedger({ dailyRevenue, stats, from, to }: PrintableLedgerProps) {
  const periodLabel = from && to
    ? `${format(parseISO(from), "MMM d, yyyy")} – ${format(parseISO(to), "MMM d, yyyy")}`
    : "Current month";

  const summary = [
    { label: "Gross item sales", value: rs(stats.grossSales) },
    { label: "Discounts", value: rs(stats.totalDiscounts) },
    { label: "Net item sales", value: rs(stats.netRevenue) },
    { label: "Delivery fees", value: rs(stats.totalDeliveryFees) },
    { label: "Total order value", value: rs(stats.orderValue), strong: true },
    { label: "Orders", value: stats.totalOrders.toLocaleString("en-PK") },
    { label: "Collected", value: rs(stats.paidAmount) },
    { label: "Unpaid", value: rs(stats.unpaidAmount) },
  ];

  return (
    <>
      <style>{`
        @media print {
          @page { size: 80mm auto; margin: 0; }
          body:has(.finance-ledger-print) {
            width: 80mm !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            color: #000 !important;
            font-family: 'Courier New', Courier, monospace !important;
          }
          body:has(.finance-ledger-print) main,
          body:has(.finance-ledger-print) [data-sidebar="inset"] {
            width: 80mm !important;
            max-width: 80mm !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          body:has(.finance-ledger-print) .admin-theme main > .flex-1 {
            min-height: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          .finance-dashboard-page > :not(.finance-ledger-print):not(style) {
            display: none !important;
          }
          .finance-ledger-print {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            display: block !important;
            width: 80mm !important;
            max-width: 80mm !important;
            box-sizing: border-box !important;
            margin: 0 !important;
            padding: 3mm 4mm !important;
            color: #000 !important;
            background: #fff !important;
            font-family: 'Courier New', Courier, monospace !important;
            font-size: 11px !important;
            line-height: 1.3 !important;
          }
          .finance-ledger-print header { display: block !important; }
          .finance-ledger-print * { box-sizing: border-box !important; }
          .finance-ledger-header { margin-bottom: 8px; text-align: center; }
          .finance-ledger-title { margin: 8px 0; font-size: 20px; font-weight: 900; overflow-wrap: anywhere; }
          .finance-ledger-subtitle { font-size: 16px; font-weight: 900; letter-spacing: 1px; }
          .finance-ledger-separator { border-bottom: 2px dashed #000; margin: 6px 0; }
          .finance-ledger-section-title { margin: 6px 0; font-size: 14px; font-weight: 900; text-align: center; }
          .finance-ledger-row { display: flex; justify-content: space-between; gap: 4px; margin: 3px 0; padding: 0; }
          .finance-ledger-row > :first-child { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
          .finance-ledger-row > :last-child { flex: 0 1 auto; max-width: 46%; text-align: right; white-space: normal; overflow-wrap: anywhere; word-break: break-word; }
          .finance-ledger-row-strong { border-top: 1px dashed #000; margin-top: 4px; padding-top: 4px; font-weight: 900; }
          .finance-ledger-day { break-inside: avoid; page-break-inside: avoid; }
          .finance-ledger-heading { break-after: avoid; page-break-after: avoid; }
        }
      `}</style>

      <article className="finance-ledger-print hidden text-black print:block">
        <header className="finance-ledger-header finance-ledger-heading">
          <div className="finance-ledger-separator" />
          <h1 className="finance-ledger-title">FINANCIAL REPORT</h1>
          <div className="finance-ledger-subtitle">PERIOD SUMMARY</div>
          <div className="finance-ledger-separator" />
          <p>Period: {periodLabel}</p>
          <p>Printed: {format(new Date(), "dd/MM/yyyy hh:mm a")}</p>
        </header>

        <section>
          {summary.map((item) => (
            <div key={item.label} className={`finance-ledger-row${item.strong ? " finance-ledger-row-strong" : ""}`}>
              <span>{item.label}</span>
              <span>{item.value}</span>
            </div>
          ))}
        </section>

        <div className="finance-ledger-separator" />

        <section>
          <h2 className="finance-ledger-section-title finance-ledger-heading">DAILY TOTALS</h2>
          {dailyRevenue.length ? dailyRevenue.map((row) => (
            <div key={row.date} className="finance-ledger-day">
              <div className="finance-ledger-separator" />
              <div className="finance-ledger-row" style={{ fontWeight: 900 }}>
                <span>{format(parseISO(row.date), "EEE, MMM d")}</span>
                <span>{row.orders.toLocaleString("en-PK")} orders</span>
              </div>
              <AmountRow label="Gross item sales" amount={row.netSales + row.discounts} />
              <AmountRow label="Discounts" amount={row.discounts} />
              <AmountRow label="Net item sales" amount={row.netSales} />
              <AmountRow label="Delivery fees" amount={row.deliveryFees} />
              <AmountRow label="Order value" amount={row.orderValue} strong />
            </div>
          )) : (
            <p style={{ textAlign: "center", padding: "4px 0" }}>No sales recorded for this period.</p>
          )}
        </section>

        <div className="finance-ledger-separator" />
        <footer style={{ textAlign: "center", fontSize: "10px", marginTop: "8px", fontWeight: 600 }}>
          End of Report
        </footer>
      </article>
    </>
  );
}
