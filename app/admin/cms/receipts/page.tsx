// app/admin/cms/receipts/page.tsx
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { getReceiptSettings } from "@/server/actions/cms";
import { ReceiptBuilderClient } from "./receipt-builder-client";
import { Skeleton } from "@/components/ui/skeleton";
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";

export const metadata = { title: "Receipt Builder | CMS" };
export const dynamic = "force-dynamic";

async function ReceiptBuilderPage() {
  const { data, restaurant, error } = await getReceiptSettings();
  if (error || !data) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Receipt settings could not be loaded</AlertTitle>
        <AlertDescription>{error ?? "Refresh the page before editing receipt settings."}</AlertDescription>
      </Alert>
    );
  }
  return <ReceiptBuilderClient initialSettings={data} restaurant={restaurant} />;
}

export default async function Page() {
  await verifySessionOrRedirect(["admin"]);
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
