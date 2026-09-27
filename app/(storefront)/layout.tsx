import { Navbar } from "@/components/storefront/layout/Navbar";
import { FloatingBucket } from "@/components/storefront/bucket/FloatingBucket";

export default function StorefrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div 
      className="min-h-screen flex flex-col font-sans"
      style={{
        "--primary": "#FF5733",
        "--primary-foreground": "#FFFFFF",
        "--ring": "#FF5733",
      } as React.CSSProperties}
    >
      <Navbar />
      <main className="flex-1">
        {children}
      </main>
      <FloatingBucket />
    </div>
  );
}
