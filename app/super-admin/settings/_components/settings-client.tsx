import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CircleCheck, LockKeyhole } from "lucide-react";

export function SettingsClient() {
  return (
    <div className="space-y-6">
      <PageHeader heading="Platform Configuration" description="Runtime credentials are managed through the deployment environment." />
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><LockKeyhole className="size-5 text-muted-foreground" />Secure configuration</CardTitle>
          <CardDescription>Unused legacy credential fields have been removed from this page and its client data model.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-start gap-3 text-sm text-muted-foreground">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <p>WhatsApp and payment credentials are configured server-side. Subscription prices and billing plans are managed in Finance → Billing.</p>
        </CardContent>
      </Card>
    </div>
  );
}
