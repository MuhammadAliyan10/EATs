import React from "react";

export default async function CityPortalPage({
  params,
}: {
  params: Promise<{ citySlug: string }>;
}) {
  const { citySlug } = await params;

  return (
    <div className="w-full min-h-screen bg-zinc-50 p-6 pb-32">
      <h1 className="text-3xl font-bold text-zinc-900 mb-4">Welcome to {citySlug}</h1>
      <p className="text-zinc-600">
        This is a fresh, blank home page as requested. The top navbar and bottom navigation should now be clearly visible!
      </p>

      {/* Some dummy content to make the page scrollable so we can test the sticky navs */}
      <div className="mt-10 space-y-4">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
          <div key={i} className="h-24 bg-white rounded-xl border border-zinc-200 shadow-sm flex items-center justify-center text-zinc-400">
            Placeholder Card {i}
          </div>
        ))}
      </div>
    </div>
  );
}
