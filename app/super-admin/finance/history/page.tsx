import type { Metadata } from "next";
import { HistoryClient } from "./_components/history-client";

export const metadata: Metadata = {
  title: "Finance History",
};

export default function TransactionHistoryPage() {
  return <HistoryClient />;
}
