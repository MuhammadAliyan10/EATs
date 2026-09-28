import type { Metadata } from "next";
import { UsersClient } from "./_components/users-client";

export const metadata: Metadata = {
  title: "Users",
};

export default function PlatformUsersPage() {
  return <UsersClient />;
}
