import type { Metadata } from "next";
import { RiderBoard } from "@/components/features/rider/rider-board";

export const metadata: Metadata = {
  title: "Rider Dashboard",
};

export default function RiderPage() {
  return <RiderBoard />;
}
