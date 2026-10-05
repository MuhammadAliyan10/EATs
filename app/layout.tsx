// app/layout.tsx
import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Inter, Figtree, Style_Script } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { CrossTabSessionSync } from "@/components/auth/cross-tab-session-sync";
import QueryProvider from "@/components/providers/query-provider";
import { Toaster } from "@/components/ui/sonner";
import { PwaInstallPrompt } from "@/components/storefront/layout/PwaInstallPrompt";


// ─────────────────────────────────────────────
// Typography
// Heading: Inter
// Body:    Figtree
// ─────────────────────────────────────────────
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-heading",
  display: "swap",
});

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const styleScript = Style_Script({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-signature",
  display: "swap",
});

// ─────────────────────────────────────────────
// SEO — Root Metadata
// ─────────────────────────────────────────────
export const metadata: Metadata = {
  metadataBase: new URL("https://eatspk.com/"),
  title: {
    default: "Eats | Discover Local Restaurants, Food & Deals",
    template: "%s | Eats",
  },
  description:
    "Discover local restaurants, browse menus, find deals, and order food in supported cities across Pakistan.",
  keywords: [
    "Eats",
    "order food online",
    "local restaurants Pakistan",
    "food delivery Pakistan",
    "restaurant menus Pakistan",
    "local food deals",
  ],
  authors: [{ name: "Eats", url: "https://eatspk.com" }],
  creator: "Eats",
  publisher: "Eats",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_PK",
    url: "https://eatspk.com",
    siteName: "Eats",
    title: "Eats | Discover Local Restaurants, Food & Deals",
    description: "Find restaurants, explore menus, discover local deals, and order food in your city with Eats.",
    images: [
      {
        url: "/og-image.jpg",
        width: 1200,
        height: 630,
        alt: "Eats — Discover local restaurants and food",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Eats | Discover Local Restaurants, Food & Deals",
    description: "Find restaurants, explore menus, and order food in your city with Eats.",
    images: ["/og-image.jpg"],
  },
  icons: {
    icon: [
      { url: "/favicon/favicon.ico", sizes: "any" },
      { url: "/favicon/icon0.svg", type: "image/svg+xml", sizes: "any" },
      { url: "/favicon/icon1.png", type: "image/png", sizes: "96x96" },
    ],
    apple: "/favicon/apple-icon.png",
  },
  manifest: "/site.webmanifest",
  category: "food",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

interface LayoutProps {
  children: React.ReactNode;
}

export default function RootLayout({ children }: LayoutProps) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("h-full antialiased overflow-x-hidden", inter.variable, figtree.variable, styleScript.variable)}
    >
      <head>
        {/* Preconnect to Google Fonts CDN */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Structured data for the Eats marketplace, not an individual restaurant. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify([
              {
                "@context": "https://schema.org",
                "@type": "Organization",
                name: "Eats",
                description: "A platform to discover local restaurants, browse menus, find deals, and order food.",
                url: "https://eatspk.com",
                logo: {
                  "@type": "ImageObject",
                  url: "https://eatspk.com/Eats/Logo.png",
                },
              },
              {
                "@context": "https://schema.org",
                "@type": "WebSite",
                name: "Eats",
                url: "https://eatspk.com",
                inLanguage: "en-PK",
                publisher: { "@type": "Organization", name: "Eats", url: "https://eatspk.com" },
              },
            ]),
          }}
        />
        {/* Register Service Worker for PWA installability */}
        <Script
          id="register-service-worker"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                var registerServiceWorker = function() {
                  navigator.serviceWorker.register('/sw.js').then(
                    function(registration) { console.log('SW registered'); },
                    function(err) { console.log('SW registration failed: ', err); }
                  );
                };
                if (document.readyState === 'complete') registerServiceWorker();
                else window.addEventListener('load', registerServiceWorker, { once: true });
              }
            `,
          }}
        />
      </head>
      <body suppressHydrationWarning className="min-h-full flex flex-col bg-background text-foreground">

        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider>
            <QueryProvider>
              <CrossTabSessionSync />
              <main id="main-content" className="flex-1">
                {children}
              </main>
            </QueryProvider>
          </TooltipProvider>
        </ThemeProvider>
        <Toaster position="top-center" />
        <PwaInstallPrompt />
      </body>
    </html>
  );
}
