import { PageHeader } from "@/components/shared/page-header";

export function SuperAdminSectionShell({ title, description }: { title: string; description: string }) {
  return (
    <section className="space-y-6">
      <PageHeader heading={title} description={description} />
      <div className="rounded-lg border border-dashed bg-muted/20 px-5 py-8 text-sm text-muted-foreground">
        This section is reserved for its upcoming Super Admin workflow.
      </div>
    </section>
  );
}
