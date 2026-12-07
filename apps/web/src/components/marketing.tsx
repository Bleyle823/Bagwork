import Link from "next/link";
import { ThemeToggle } from "./theme";
import { Wordmark } from "./mark";

const links = [
  ["/about", "About"],
  ["/blog", "Blog"],
  ["/careers", "Careers"],
  ["/docs", "Docs"],
];

export function MarketingHeader() {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-bg/85 px-5 backdrop-blur md:px-10">
      <Link href="/" aria-label="Bagwork home">
        <Wordmark className="text-sm" />
      </Link>
      <nav className="hidden items-center gap-8 text-sm text-muted md:flex">
        {links.map(([href, label]) => (
          <Link key={href} href={href} className="hover:text-ink">
            {label}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-3">
        <ThemeToggle />
        <details className="relative md:hidden">
          <summary className="cursor-pointer list-none rounded-full border border-line px-3 py-1.5 text-sm">Menu</summary>
          <div className="absolute right-0 mt-2 w-40 rounded-xl border border-line bg-card p-2">
            {links.map(([href, label]) => (
              <Link key={href} href={href} className="block rounded-lg px-3 py-2 text-sm hover:bg-wash">
                {label}
              </Link>
            ))}
          </div>
        </details>
        <Link href="/markets" className="rounded-full border border-line bg-card px-4 py-2 text-sm">
          Open app
        </Link>
      </div>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-line px-6 py-10 text-sm text-faint">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4">
        <Wordmark className="text-xs" />
        <p>Devnet markets. The Solana programs define settlement. This deployment does not move mainnet USDC.</p>
      </div>
    </footer>
  );
}

export function Prose({ title, lede, children }: { title: string; lede: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-5xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-4 text-lg text-muted">{lede}</p>
      <div className="mt-10 space-y-4 text-muted [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc">
        {children}
      </div>
    </article>
  );
}
