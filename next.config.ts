import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Server Function arguments can contain credentials. Avoid writing them to
  // development terminal logs during login and other sensitive mutations.
  logging: {
    serverFunctions: false,
  },
  async headers() {
    const securityHeaders = [
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none';" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
    ];
    return [
      { source: "/:path*", headers: securityHeaders },
    ];
  },
  images: {
    remotePatterns: [
      // 1. Your Existing Unsplash Configs
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "source.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "plus.unsplash.com",
      },

      // 2. High-Quality Food Stock Photography
      {
        protocol: "https",
        hostname: "images.pexels.com", // Pexels
      },
      {
        protocol: "https",
        hostname: "pixabay.com", // Pixabay
      },

      // 3. Production Image Hosting (For when the client uploads real photos)
      {
        protocol: "https",
        hostname: "res.cloudinary.com", // Cloudinary
      },
      {
        protocol: "https",
        hostname: "*.public.blob.vercel-storage.com", // Vercel Blob
      },

      // 4. Integrations
      {
        protocol: "https",
        hostname: "scontent.whatsapp.net", // WhatsApp CDN (If you ever pull WA profile pics)
      },

      // 5. Cloudflare R2 for menu item images
      {
        protocol: "https",
        hostname: "pub-c861cc9241d547ccb293efab11737dbe.r2.dev", // Cloudflare R2
      }
    ],
  },
};

export default nextConfig;
