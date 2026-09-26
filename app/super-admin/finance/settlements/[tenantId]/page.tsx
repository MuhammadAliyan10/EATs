import { TenantAnalyticsClient } from "./_components/tenant-analytics-client";

export default function TenantAnalyticsPage({ params }: { params: { tenantId: string } }) {
  return <TenantAnalyticsClient tenantId={params.tenantId} />;
}
