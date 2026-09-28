import type { Metadata } from "next";
import { MatrixClient } from "./_components/matrix-client";

export const metadata: Metadata = {
  title: "Matrix",
};

export default function MatrixAnalyticsPage() {
  return <MatrixClient />;
}
