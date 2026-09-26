import { PageHeader } from "@/components/shared/page-header";

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Platform Settings" 
        description="Global configurations for the SaaS platform." 
      />
      <div className="p-12 border border-dashed rounded-xl flex items-center justify-center text-zinc-400 bg-zinc-50/50">
        Settings UI coming soon...
      </div>
    </div>
  );
}
