import type { Metadata } from "next";
import { FailedMessagesClient } from "./_components/failed-messages-client";

export const metadata: Metadata = { title: "Failed Message Delivery" };

export default function FailedMessageDeliveryPage() {
  return <FailedMessagesClient />;
}
