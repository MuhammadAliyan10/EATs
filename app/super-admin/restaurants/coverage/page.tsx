import type { Metadata } from "next";
import { CoverageClient } from "./_components/coverage-client";

export const metadata: Metadata = {
  title: "Coverage",
};

export default function GeospatialCoveragePage() {
  return <CoverageClient />;
}
