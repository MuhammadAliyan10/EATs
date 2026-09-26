import { PageHeader } from "@/components/shared/page-header";

export default function GlobalCMSPage() {
  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Global CMS" 
        description="Manage global landing pages, FAQs, and marketing assets." 
      />
      <div className="p-12 border border-dashed rounded-xl flex items-center justify-center text-zinc-400 bg-zinc-50/50">
        Global CMS UI coming soon...
      </div>
    </div>
  );
}
