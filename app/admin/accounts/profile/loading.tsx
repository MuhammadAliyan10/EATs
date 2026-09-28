import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shared/page-header";

export default function AdminProfileLoading() {
  return (
    <div className="space-y-6 w-full max-w-5xl">
      <PageHeader
        heading="Admin Profile"
        description="Manage your personal account details and profile picture."
      />
      
      <div className="grid gap-8 lg:grid-cols-3">
        {/* Profile Picture Card */}
        <div className="lg:col-span-1">
          <Skeleton className="w-full h-64 rounded-xl" />
        </div>

        {/* Profile Details Form */}
        <div className="lg:col-span-2 space-y-6">
          <Skeleton className="w-full h-64 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
