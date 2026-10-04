import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomerSignOutButton } from "@/components/features/customer-auth/customer-signout-button";

export const metadata: Metadata = { title: "Your Eats account", robots: { index: false, follow: false } };

export default async function CustomerAccountPage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/account/login");
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 pb-16 sm:px-6 lg:px-8">
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-primary">Your account</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">Hi, {customer.fullName.split(/\s+/u)[0]}</h1>
        <p className="mt-2 text-muted-foreground">Manage your Eats profile, saved details, and discovery preferences.</p>
      </div>
      <CustomerSignOutButton />
    </header>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[
        { title: "Profile", description: "Your name and verified mobile number.", href: "/account/profile" },
        { title: "Saved addresses", description: "Keep delivery locations ready for checkout.", href: "/account/addresses" },
        { title: "Your interests", description: "Choose what you want Eats to recommend.", href: "/account/interests" },
        { title: "Favorites", description: "Restaurants and menu items you saved.", href: "/account/favorites" },
        { title: "Order history", description: "Orders placed from your verified number.", href: "/account/orders" },
        { title: "Reviews", description: "Reviews linked to your completed orders.", href: "/account/reviews" },
      ].map((item) => <Link key={item.href} href={item.href} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Card className="h-full transition-colors hover:border-primary/40"><CardHeader><CardTitle className="text-lg">{item.title}</CardTitle><CardDescription>{item.description}</CardDescription></CardHeader><CardContent><span className="text-sm font-semibold text-primary">Open</span></CardContent></Card></Link>)}
    </div>
  </main>;
}
