import type { Metadata } from "next";
import { LaunchReadinessClient } from "./_components/launch-readiness-client";

export const metadata: Metadata = { title: "Launch Readiness" };

export default function LaunchReadinessPage() {
  return <LaunchReadinessClient />;
}
