import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ClipboardList, Heart, MapPin, MessageSquareText, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CustomerAccountPageHeader } from "@/components/storefront/account/CustomerAccountPageHeader";

export const metadata: Metadata = { title: "Your Eats account", robots: { index: false, follow: false } };

const accountSections: { title: string; description: string; href: string; Icon: LucideIcon }[] = [
  { title: "Profile", description: "Your name and verified number", href: "/account/profile", Icon: UserRound },
  { title: "Saved addresses", description: "Manage delivery locations", href: "/account/addresses", Icon: MapPin },
  { title: "Your interests", description: "Choose what Eats recommends", href: "/account/interests", Icon: Sparkles },
  { title: "Favorites", description: "Restaurants and dishes you saved", href: "/account/favorites", Icon: Heart },
  { title: "Order history", description: "Review your past orders", href: "/account/orders", Icon: ClipboardList },
  { title: "Reviews", description: "See your restaurant reviews", href: "/account/reviews", Icon: MessageSquareText },
];

export default async function CustomerAccountPage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/account/login");
  return <main className="mx-auto w-full max-w-5xl px-4 py-7 pb-16 sm:px-6 sm:py-10 lg:px-8">
    <CustomerAccountPageHeader title="Your account" description="Manage your profile, saved details, and Eats preferences." isAccountHome />
    <Card className="mb-6 rounded-xl py-0 shadow-none">
      <CardContent className="flex items-center gap-4 p-4">
        <div aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
          {customer.fullName.trim().charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold">{customer.fullName}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{customer.phone}</span>
            <Badge variant="secondary" className="h-5 px-2 text-[11px]">Verified</Badge>
          </div>
        </div>
      </CardContent>
    </Card>

    <section aria-labelledby="account-sections-heading">
      <div className="mb-3">
        <h2 id="account-sections-heading" className="text-lg font-semibold">Account settings</h2>
        <p className="mt-1 text-sm text-muted-foreground">Manage your details and Eats preferences.</p>
      </div>
      <nav aria-label="Account pages" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {accountSections.map(({ title, description, href, Icon }) => (
          <Link key={href} href={href} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full rounded-xl py-0 shadow-none transition-colors hover:border-primary/40">
              <CardContent className="flex min-h-20 items-center gap-3 p-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{title}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{description}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </nav>
    </section>
  </main>;
}
