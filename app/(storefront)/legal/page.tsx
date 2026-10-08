import type { Metadata } from "next";
import Link from "next/link";
import { legalDocuments } from "@/lib/legal/documents";

export const metadata: Metadata = { title: "Legal Center", description: "Review Eats terms, privacy, refunds, restaurant terms, and community guidelines." };

export default function LegalCenterPage() {
  return <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
    <Link href="/" className="text-sm font-medium text-primary underline underline-offset-4">← Back to Eats</Link>
    <header className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[.18em] text-primary">Eats policies</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Legal Center</h1><p className="mt-3 text-base leading-7 text-muted-foreground">Read how the Eats website and restaurant services currently work.</p></header>
    <div role="status" className="mt-7 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><strong>Review drafts · not effective.</strong> These documents are being prepared for launch. The Eats legal operator and several business details still need confirmation, and Pakistani legal and tax review is required before publication.</div>
    <ul className="mt-6 grid gap-3 sm:grid-cols-2">
      {legalDocuments.map((document) => <li key={document.key}><Link href={`/legal/${document.slug}`} className="block h-full rounded-lg border bg-card p-5 transition hover:border-primary/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="font-semibold">{document.title}</span><span className="mt-2 block text-sm leading-6 text-muted-foreground">{document.summary}</span><span className="mt-4 block text-xs text-muted-foreground">Version {document.version} · Updated {document.lastUpdated} · Not effective</span></Link></li>)}
    </ul>
    <section className="mt-8 rounded-lg border p-5"><h2 className="font-semibold">Support, orders, and privacy requests</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Email <a className="font-medium text-primary underline underline-offset-4" href="mailto:aliyannadeem10@gmail.com">aliyannadeem10@gmail.com</a>. Include your order number for an order issue. This is the Eats contact email currently published on the website.</p></section>
  </main>;
}
