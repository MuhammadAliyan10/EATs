import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Platform access",
  robots: { index: false, follow: false },
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
