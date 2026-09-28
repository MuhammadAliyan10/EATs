import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Platform Login",
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
