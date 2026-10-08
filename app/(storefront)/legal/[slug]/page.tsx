import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { legalDocumentBySlug, legalDocuments } from "@/lib/legal/documents";

export function generateStaticParams() { return legalDocuments.map(({ slug }) => ({ slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const document = legalDocumentBySlug[slug];
  return document ? { title: document.title, description: document.summary } : {};
}

export default async function LegalDocumentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const document = legalDocumentBySlug[slug];
  if (!document) notFound();
  return <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12 print:max-w-none print:px-0 print:py-0">
    <Link href="/legal" className="text-sm font-medium text-primary underline underline-offset-4 print:hidden">← Legal Center</Link>
    <article className="mt-5 rounded-xl border bg-card p-5 shadow-sm sm:p-8 print:mt-0 print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <header className="border-b pb-5">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-primary">Eats · Review draft</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{document.title}</h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted-foreground">{document.summary}</p>
        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-muted-foreground">Version</dt><dd className="font-medium">{document.version}</dd></div>
          <div><dt className="text-muted-foreground">Effective date</dt><dd className="font-medium">Not effective — pending review</dd></div>
          <div><dt className="text-muted-foreground">Last updated</dt><dd className="font-medium">{document.lastUpdated}</dd></div>
        </dl>
      </header>
      <div role="status" className="mt-5 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950"><strong>Draft only.</strong> Do not rely on this as a final agreement or policy. Eats must confirm its legal operator and launch facts and obtain Pakistani professional review before making it effective.</div>
      <div className="mt-7 divide-y">
        {document.sections.map((section) => <section key={section.heading} className="break-inside-avoid py-5 first:pt-0 last:pb-0">
          <h2 className="text-lg font-semibold tracking-tight">{section.heading}</h2>
          {section.paragraphs?.map((paragraph, index) => <p key={index} className="mt-2 text-sm leading-7 text-muted-foreground">{paragraph}</p>)}
          {section.bullets ? <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-7 text-muted-foreground">{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul> : null}
        </section>)}
      </div>
    </article>
    <p className="mt-5 text-xs text-muted-foreground print:hidden">Questions? <a className="underline underline-offset-4" href="mailto:aliyannadeem10@gmail.com">Contact Eats</a>.</p>
  </main>;
}
