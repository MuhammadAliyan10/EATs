import { format, parseISO } from "date-fns";
import type { DailyRevenue, FinancialStats } from "@/server/actions/finance";

interface PrintableLedgerProps {
  dailyRevenue: DailyRevenue[];
  stats: FinancialStats;
  from?: string;
  to?: string;
}

const rs = (amount: number) => `Rs. ${amount.toLocaleString()}`;

export function PrintableLedger({ dailyRevenue, stats, from, to }: PrintableLedgerProps) {
  const periodLabel = from && to
    ? `${format(parseISO(from), "MMM d, yyyy")} — ${format(parseISO(to), "MMM d, yyyy")}`
    : "Current month";

  return (
    <div className="hidden font-sans text-black print:block">
      <div className="mb-6 border-b-2 border-black pb-4">
        <h1 className="text-2xl font-black tracking-tight">Financial Report</h1>
        <p className="mt-1 text-sm font-semibold">Period: {periodLabel}</p>
        <p className="mt-1 text-xs text-gray-500">Generated: {format(new Date(), "MMM d, yyyy 'at' h:mm a")}</p>
      </div>

      <div className="mb-8 grid grid-cols-4 gap-3">
        {[
          { label: "Gross item sales", value: rs(stats.grossSales) },
          { label: "Discounts", value: rs(stats.totalDiscounts) },
          { label: "Sales after discounts", value: rs(stats.netRevenue) },
          { label: "Delivery fees", value: rs(stats.totalDeliveryFees) },
          { label: "Total order value", value: rs(stats.orderValue) },
          { label: "Orders", value: stats.totalOrders.toLocaleString() },
          { label: "Received by restaurant", value: rs(stats.paidAmount) },
          { label: "Still unpaid", value: rs(stats.unpaidAmount) },
        ].map((item) => (
          <div key={item.label} className="border border-gray-300 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">{item.label}</p>
            <p className="mt-1 text-sm font-black">{item.value}</p>
          </div>
        ))}
      </div>

      <h2 className="mb-3 border-b border-gray-300 pb-2 text-base font-black">Daily totals</h2>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-gray-100">
            {[
              { label: "Date", right: false },
              { label: "Orders", right: true },
              { label: "Gross item sales", right: true },
              { label: "Discounts", right: true },
              { label: "Sales after discounts", right: true },
              { label: "Delivery fees", right: true },
              { label: "Total order value", right: true },
            ].map(({ label, right }) => (
              <th key={label} className={`border border-gray-300 px-2 py-2 font-bold ${right ? "text-right" : "text-left"}`}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dailyRevenue.map((row, index) => {
            const grossSales = row.netSales + row.discounts;
            return (
              <tr key={row.date} className={index % 2 === 0 ? "" : "bg-gray-50"}>
                <td className="border border-gray-300 px-2 py-1.5">{format(parseISO(row.date), "EEE, MMM d yyyy")}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-right">{row.orders.toLocaleString()}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-right">{rs(grossSales)}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-right">{rs(row.discounts)}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-right font-semibold">{rs(row.netSales)}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-right">{rs(row.deliveryFees)}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-right font-bold">{rs(row.orderValue)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-gray-200 font-black">
            <td className="border border-gray-300 px-2 py-2">TOTAL</td>
            <td className="border border-gray-300 px-2 py-2 text-right">{stats.totalOrders.toLocaleString()}</td>
            <td className="border border-gray-300 px-2 py-2 text-right">{rs(stats.grossSales)}</td>
            <td className="border border-gray-300 px-2 py-2 text-right">{rs(stats.totalDiscounts)}</td>
            <td className="border border-gray-300 px-2 py-2 text-right">{rs(stats.netRevenue)}</td>
            <td className="border border-gray-300 px-2 py-2 text-right">{rs(stats.totalDeliveryFees)}</td>
            <td className="border border-gray-300 px-2 py-2 text-right">{rs(stats.orderValue)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="mt-8 flex justify-between border-t border-gray-300 pt-4 text-xs text-gray-500">
        <span>System-generated financial report.</span>
        <span>Daily order value includes discounts and delivery fees exactly once.</span>
      </div>
    </div>
  );
}
