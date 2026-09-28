import type { Metadata } from "next";
import { CMSClient } from "./_components/cms-client";

export const metadata: Metadata = {
  title: "Cms",
};

export default function CMSPage() {
  return <CMSClient />;
}
