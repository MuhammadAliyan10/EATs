// app/admin/cms/receipts/page.tsx
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { getReceiptSettings } from "@/server/actions/cms";
import { ReceiptBuilderClient } from "./receipt-builder-client";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata = { title: "Receipt Builder | CMS" };
export const dynamic = "force-dynamic";

async function ReceiptBuilderPage() {
  const { data, restaurant } = await getReceiptSettings();
  return <ReceiptBuilderClient initialSettings={data} restaurant={restaurant} />;
}

export default function Page() {
  return (
    <div className="space-y-6">
      <PageHeader
        heading="Receipt Builder"
        description="Customise the layout and content of your printed order receipts."
      />
      <Suspense fallback={<Skeleton className="w-full h-[600px]" />}>
        <ReceiptBuilderPage />
      </Suspense>
    </div>
  );
}
