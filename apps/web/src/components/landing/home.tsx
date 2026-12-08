import Link from "next/link";
import { CollateralDemo } from "./demo";
import { HeroArt, TileField } from "./hero-slides";
import { featuredCards } from "@/lib/featured";

export async function Landing() {
  const cards = await featuredCards();
  return (
    <div>
      <section className="mx-auto grid max-w-[1200px] items-center gap-8 px-6 pb-20 pt-16 lg:grid-cols-2">
        <div>
          <h1 className="text-[64px] font-semibold leading-[0.9] tracking-[-0.045em] sm:text-[88px]">
            Trade what
            <br />
            happens
            <br />
            next.
          </h1>
          <p className="mt-6 max-w-md text-lg text-[#b7b7c2]">
            Live odds from Polymarket and Kalshi. Trade a single outcome, or combine markets into one combo. Devnet test USDC.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href="/markets" className="rounded-full bg-[#7c6bff] px-5 py-3 font-medium text-white shadow-[0_0_36px_rgba(124,107,255,0.35)]">
              Start trading
            </Link>
            <span className="text-sm text-[#9a9aa6]">Settled on Solana</span>
          </div>
        </div>
        <HeroArt cards={cards.slice(0, 4)} />
      </section>

      <section className="mx-auto grid max-w-[1200px] items-center gap-10 px-6 py-20 lg:grid-cols-2">
        <div>
          <h2 className="text-5xl font-semibold leading-[0.95] tracking-[-0.04em] sm:text-6xl">
            Solana&apos;s prediction markets, for everyone.
          </h2>
          <p className="mt-6 max-w-md text-lg text-[#b7b7c2]">Sports, crypto, and the economy in one platform.</p>
        </div>
        <TileField cards={cards} />
      </section>

      <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-6 py-16 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 className="text-5xl font-semibold tracking-tight sm:text-6xl">Combine your calls.</h2>
          <p className="mt-4 max-w-sm text-[#b7b7c2]">A Combo joins two to five outcomes into one position with one payout.</p>
          <ol className="mt-8 space-y-3 text-lg">
            <li>Pick</li>
            <li>Request</li>
            <li className="font-semibold">Compete</li>
            <li className="text-[#b7b7c2]">Makers answer with payouts. You take the best.</li>
            <li>Lock</li>
            <li>Settle</li>
          </ol>
        </div>
        <div className="iso-stage relative max-sm:overflow-hidden h-[420px]">
          <div className="absolute right-6 top-0 flex gap-4">
            {["9.10×", "9.42×", "8.85×"].map((quote) => (
              <div key={quote} className="rounded-2xl border border-[#7c6bff]/50 bg-[#14141a] px-4 py-3 text-center">
                <div className="text-xs text-[#b7a6ff]">{quote}</div>
                <div className="mt-2 text-sm text-[#d7d7de]">Maker</div>
              </div>
            ))}
          </div>
          <p className="absolute right-8 top-28 text-xs text-[#8d8d98]">Up to five legs</p>
          <HeroArt cards={cards.slice(0, 4)} />
        </div>
      </section>

      <section className="mx-auto grid max-w-[1200px] items-center gap-10 px-6 py-16 lg:grid-cols-[1fr_0.7fr_1fr]">
        <div className="space-y-10">
          <Device title="Book" subtitle="The trading engine" copy="Every market and order book lives in the Bagwork markets program. Single trades settle there." bars />
          <Device title="Vault" subtitle="The combo layer" copy="The combo program holds each combo's stake and settles it when every leg resolves." />
        </div>
        <div className="hidden lg:block" />
        <div>
          <h2 className="text-5xl font-semibold leading-[0.95] tracking-tight sm:text-6xl">Built on Solana, end to end.</h2>
          <p className="mt-6 text-lg text-[#b7b7c2]">
            Solana runs the markets. Bagwork adds Combos, one balance, and an app made for trading them.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-6 py-20 lg:grid-cols-2">
        <div>
          <p className="text-[#b7b7c2]">Same $180 backs</p>
          <h2 className="text-5xl font-semibold tracking-tight">2 Combos</h2>
          <div className="iso-stage relative max-sm:overflow-hidden mt-6 h-[300px]">
            <div className="iso-plane absolute left-0 top-8">
              <div className="w-40 space-y-1">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-8 rounded-lg border border-[#7c6bff]/40 bg-[#2a2460]" style={{ width: 150 - i * 4 }} />
                ))}
                <p className="pt-2 text-sm">BTC above $100</p>
              </div>
            </div>
            <div className="iso-plane absolute left-44 top-20">
              <div className="w-36 space-y-1">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-8 rounded-lg border border-[#7c6bff]/40 bg-[#3a2e9a]" />
                ))}
                <p className="pt-2 text-sm">BTC below $80</p>
              </div>
            </div>
            <p className="absolute left-36 top-4 text-sm text-[#9a9aa6]">Can&apos;t both win</p>
          </div>
        </div>
        <div>
          <h2 className="text-5xl font-semibold leading-[0.95] tracking-tight sm:text-6xl">
            Fully backed.
            <br />
            Less locked.
          </h2>
          <p className="mt-6 text-lg text-[#b7b7c2]">
            Two Combos that can&apos;t both win shouldn&apos;t each lock their full payout. Count what a maker&apos;s whole book can lose at once, and the same money backs more Combos, so makers can quote more and pay better.
          </p>
          <p className="mt-4 text-[#b7b7c2]">
            Finding that worst case across thousands of Combos is a hard math problem. The vault program does it exactly for books of up to twelve positions.
          </p>
          <CollateralDemo />
        </div>
      </section>

      <section className="mx-auto grid max-w-[1200px] items-center gap-10 px-6 py-20 lg:grid-cols-2">
        <div className="iso-stage relative max-sm:overflow-hidden h-[360px]">
          <div className="absolute left-0 top-6 rounded-2xl border border-white/10 bg-[#16161a] px-6 py-8">Bagwork</div>
          <div className="absolute left-1/2 top-0 -translate-x-1/2 rounded-2xl border border-dashed border-white/20 px-6 py-8 text-[#b7b7c2]">Your app</div>
          <div className="absolute right-0 top-6 rounded-2xl border border-white/10 bg-[#16161a] px-6 py-8">Wallet</div>
          <div className="absolute bottom-0 left-1/2 h-40 w-40 -translate-x-1/2 rounded-3xl border border-white/10 bg-[#121216]" />
        </div>
        <div>
          <h2 className="text-5xl font-semibold leading-[0.95] tracking-tight sm:text-6xl">Combos for every app on Solana.</h2>
          <p className="mt-6 text-lg text-[#b7b7c2]">
            Bagwork Combos is a program on Solana. Any app can offer Combos to its own users, quoted by the same makers and settled by the same vault.
          </p>
          <Link href="/build" className="mt-8 inline-flex rounded-full border border-white/15 px-5 py-3">
            Build on Bagwork
          </Link>
        </div>
      </section>
    </div>
  );
}

function Device({ title, subtitle, copy, bars = false }: { title: string; subtitle: string; copy: string; bars?: boolean }) {
  return (
    <div className="flex gap-4">
      <div className="flex h-28 w-28 items-center justify-center rounded-2xl border border-white/10 bg-[#121216]">
        {bars ? (
          <div className="flex gap-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <span key={i} className={`w-1.5 ${i % 2 ? "h-6 bg-[#ff5d6c]" : "h-8 bg-[#3dd68c]"}`} />
            ))}
          </div>
        ) : (
          <span className="h-10 w-10 rounded-full border border-white/20" />
        )}
      </div>
      <div>
        <p className="text-[#7ee0c6]">{title}</p>
        <p className="text-sm text-[#8d8d98]">{subtitle}</p>
        <p className="mt-2 max-w-xs text-sm text-[#c8c8d0]">{copy}</p>
      </div>
    </div>
  );
}
