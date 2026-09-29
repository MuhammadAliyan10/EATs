import type { Metadata } from "next";
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { db } from "@/database/db";
import { users } from "@/database/schema";
import { eq } from "drizzle-orm";
import { AdminProfileForm } from "@/components/features/admin/settings/admin-profile-form";

import { PageHeader } from "@/components/shared/page-header";

export const metadata: Metadata = {
  title: "Admin Profile",
};

export const dynamic = "force-dynamic";

export default async function AdminProfilePage() {
  const session = await verifySessionOrRedirect(["admin"]);

  const user = await db.query.users.findFirst({
    where: eq(users.id, session.id),
  });

  if (!user) {
    return <div>User not found</div>;
  }

  const initialData = {
    name: user.name,
    email: user.email,
    phone: user.phone,
    phoneNumber: user.phoneNumber,
    profilePictureUrl: user.profilePictureUrl,
    createdAt: user.createdAt,
  };

  return (
    <div className="space-y-6 w-full max-w-5xl">
      <PageHeader
        heading="Admin Profile"
        description="Manage your personal account details and profile picture."
      />
      <AdminProfileForm initialData={initialData} />
    </div>
  );
}
