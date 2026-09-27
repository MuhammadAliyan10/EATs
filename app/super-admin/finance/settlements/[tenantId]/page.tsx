import { TenantAnalyticsClient } from "./_components/tenant-analytics-client";

export default async function TenantAnalyticsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const resolvedParams = await params;
  return <TenantAnalyticsClient tenantId={resolvedParams.tenantId} />;
}
