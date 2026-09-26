import { PageHeader } from "@/components/shared/page-header";

export default function PlatformUsersPage() {
  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Platform Users" 
        description="Manage global platform users, roles, and access controls." 
      />
      <div className="p-12 border border-dashed rounded-xl flex items-center justify-center text-zinc-400 bg-zinc-50/50">
        Platform Users UI coming soon...
      </div>
    </div>
  );
}
