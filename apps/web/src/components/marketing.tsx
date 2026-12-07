import Link from "next/link";
import { Wordmark } from "./mark";

const links = [
  ["/about", "About"],
  ["/blog", "Blog"],
  ["/careers", "Careers"],
  ["/docs", "Docs"],
];

export function MarketingHeader() {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-[#0c0c0e]/85 px-5 backdrop-blur md:px-10">
      <Link href="/" aria-label="Bagwork home">
        <Wordmark className="text-sm" />
      </Link>
      <nav className="hidden items-center gap-8 text-sm text-[#c8c8d0] md:flex">
        {links.map(([href, label]) => (
          <Link key={href} href={href} className="hover:text-white">
            {label}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-3">
        <details className="relative md:hidden">
          <summary className="cursor-pointer list-none rounded-full border border-white/10 px-3 py-1.5 text-sm">Menu</summary>
          <div className="absolute right-0 mt-2 w-40 rounded-xl border border-white/10 bg-[#16161a] p-2">
            {links.map(([href, label]) => (
              <Link key={href} href={href} className="block rounded-lg px-3 py-2 text-sm hover:bg-white/5">
                {label}
              </Link>
            ))}
          </div>
        </details>
        <Link href="/markets" className="rounded-full border border-white/10 bg-[#1c1c20] px-4 py-2 text-sm">
          Open app
        </Link>
      </div>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-white/5 px-6 py-10 text-sm text-[#8d8d98]">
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
      <p className="mt-4 text-lg text-[#b7b7c2]">{lede}</p>
      <div className="mt-10 space-y-4 text-[#d0d0d6] [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-white [&_li]:ml-5 [&_li]:list-disc">
        {children}
      </div>
    </article>
  );
}
