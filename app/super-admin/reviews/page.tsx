import type { Metadata } from "next";
import { ReviewModerationClient } from "./review-moderation-client";

export const metadata: Metadata = { title: "Review Moderation" };

export default function ReviewModerationPage() {
  return <ReviewModerationClient />;
}
