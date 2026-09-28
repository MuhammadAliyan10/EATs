import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Rider Dashboard",
};

export default function RiderPage() {
  notFound();
}
