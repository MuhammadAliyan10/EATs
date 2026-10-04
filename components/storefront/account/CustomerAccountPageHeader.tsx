import Link from "next/link";
import { ChevronRight } from "lucide-react";

interface CustomerAccountPageHeaderProps {
  title: string;
  description: string;
  isAccountHome?: boolean;
}

export function CustomerAccountPageHeader({ title, description, isAccountHome = false }: CustomerAccountPageHeaderProps) {
  return (
    <header className="mb-7">
      <nav aria-label="Breadcrumb" className="mb-3">
        <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <li>
            {isAccountHome ? (
              <span aria-current="page" className="font-medium text-foreground">Your account</span>
            ) : (
              <Link href="/account" className="rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Your account</Link>
            )}
          </li>
          {!isAccountHome ? (
            <>
              <li aria-hidden="true"><ChevronRight className="size-3.5" /></li>
              <li aria-current="page" className="font-medium text-foreground">{title}</li>
            </>
          ) : null}
        </ol>
      </nav>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">{description}</p>
    </header>
  );
}
