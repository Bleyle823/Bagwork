import Link from "next/link";
import { Wordmark } from "@/components/mark";

const columns = [
  {
    title: "Trade",
    links: [
      ["/markets", "Markets"],
      ["/combo", "Combos"],
      ["/sports", "Sports"],
      ["/esports", "Esports"],
      ["/crypto", "Crypto"],
      ["/economics", "Economics"],
      ["/finance", "Finance"],
      ["/portfolio", "Portfolio"],
    ],
  },
  {
    title: "Social",
    links: [
      ["/social", "Social"],
      ["/social/leaderboard", "Leaderboard"],
      ["/social/following", "Following"],
    ],
  },
  {
    title: "Company",
    links: [
      ["/about", "About"],
      ["/docs", "Docs"],
      ["/blog", "Blog"],
      ["/careers", "Careers"],
      ["/build", "Build"],
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-white/[0.08] bg-[#1a1a1a] text-sm text-[#b4b4be]">
      <div className="mx-auto grid max-w-[1200px] gap-x-12 gap-y-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] lg:gap-16">
        <div className="max-w-sm">
          <Link href="/markets" aria-label="Bagwork markets" className="inline-flex rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7c6bff]">
            <Wordmark className="text-base text-[#f4f4f5]" />
          </Link>
          <p className="mt-5 leading-6">
            Prediction markets and combos on Solana. Singles show Polymarket and Kalshi prices. Settlement is the Bagwork programs, in test USDC on devnet.
          </p>
        </div>
        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <h2 className="text-sm font-medium text-[#f4f4f5]">{column.title}</h2>
            <ul className="mt-4 space-y-2.5">
              {column.links.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="rounded-sm hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7c6bff]">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/[0.08]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-6 py-5">
          <p>© {new Date().getFullYear()} Bagwork</p>
          <p>Devnet only. This deployment does not move mainnet USDC.</p>
        </div>
      </div>
    </footer>
  );
}
