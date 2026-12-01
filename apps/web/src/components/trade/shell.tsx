"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Wordmark } from "@/components/mark";
import { formatUsd } from "@/lib/money";
import { DepositDialog } from "./deposit";
import type { SessionView } from "@/lib/types";
import { useAuth } from "./state";

const tabs = [
  ["/markets", "All"],
  ["/combo", "Combos"],
  ["/sports", "Sports"],
  ["/esports", "Esports"],
  ["/crypto", "Crypto"],
  ["/economics", "Economics"],
  ["/finance", "Finance"],
];

export function Shell({ session, children }: { session: SessionView | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const openAuth = useAuth();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [depositOpen, setDepositOpen] = useState(false);
  const onCombo = pathname === "/combo";

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (onCombo) {
      router.push(q ? `/combo?q=${encodeURIComponent(q)}` : "/combo");
      return;
    }
    router.push(q ? `/markets?q=${encodeURIComponent(q)}` : "/markets");
  }

  return (
    <div className="min-h-screen bg-[#0e0e11] text-[#f4f4f5]">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-[#0e0e11]/90 backdrop-blur">
        <div className="flex h-14 items-center gap-4 px-4">
          <Link href="/markets" aria-label="Bagwork markets">
            <Wordmark className="text-xs sm:text-sm" />
          </Link>
          <nav className="hidden items-center gap-5 text-sm text-[#c8c8d0] sm:flex">
            <Link href="/markets" className={pathname.startsWith("/markets") ? "text-white" : ""}>
              Markets
            </Link>
            {session ? (
              <Link href="/portfolio" className={pathname === "/portfolio" ? "text-white" : ""}>
                Portfolio
              </Link>
            ) : null}
            <Link href="/social" className={pathname.startsWith("/social") || pathname.startsWith("/traders") ? "text-white" : ""}>
              Social
            </Link>
            {onCombo ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#5b4dff] py-1 pl-3 pr-1 text-sm text-white">
                Combo
                <Link href="/markets" aria-label="Leave Combo" className="grid h-5 w-5 place-items-center rounded-full text-base leading-none">
                  ×
                </Link>
              </span>
            ) : null}
          </nav>
          <form className="mx-auto hidden max-w-md flex-1 md:block" onSubmit={submitSearch}>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={onCombo ? "Search markets you can combine" : "Search markets and traders..."}
              aria-label={onCombo ? "Search markets you can combine" : "Search markets and traders"}
              className="w-full rounded-full border border-white/10 bg-[#1a1a1e] px-4 py-2 text-sm outline-none placeholder:text-[#8d8d98]"
            />
          </form>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setDepositOpen(true)} className="rounded-full bg-[#2a2a30] px-4 py-1.5 text-sm">
              Deposit
            </button>
            {session ? (
              <>
                <Link href="/portfolio" className="shrink-0 text-sm text-[#d7d7de]">
                  {formatUsd(session.cashMicro)}
                </Link>
                <form action="/api/session" method="post">
                  <button
                    type="button"
                    className="rounded-full bg-[#222228] px-3 py-1.5 text-sm"
                    onClick={async () => {
                      await fetch("/api/session", { method: "DELETE" });
                      router.refresh();
                    }}
                  >
                    {session.displayName}
                  </button>
                </form>
              </>
            ) : (
              <button type="button" onClick={openAuth} className="rounded-full bg-[#2a2a30] px-4 py-2 text-sm">
                Sign in
              </button>
            )}
          </div>
        </div>
        <form className="px-4 pb-2 md:hidden" onSubmit={submitSearch}>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={onCombo ? "Search markets you can combine" : "Search markets and traders..."}
            aria-label={onCombo ? "Search markets you can combine" : "Search markets and traders"}
            className="w-full rounded-full border border-white/10 bg-[#1a1a1e] px-4 py-2 text-sm outline-none placeholder:text-[#8d8d98]"
          />
        </form>
        <nav className="flex w-full max-w-[100vw] gap-5 overflow-x-auto px-4 text-sm">
          {session ? (
            <Link href="/portfolio" className={`shrink-0 border-b-2 py-3 sm:hidden ${pathname === "/portfolio" ? "border-white text-white" : "border-transparent text-[#a1a1aa]"}`}>
              Portfolio
            </Link>
          ) : null}
          <Link href="/social" className={`shrink-0 border-b-2 py-3 sm:hidden ${pathname.startsWith("/social") || pathname.startsWith("/traders") ? "border-white text-white" : "border-transparent text-[#a1a1aa]"}`}>
            Social
          </Link>
          {tabs.map(([href, label]) => {
            const active = href === "/markets" ? pathname === "/markets" : pathname === href;
            return (
              <Link key={href} href={href} className={`shrink-0 border-b-2 py-3 ${active ? "border-white text-white" : "border-transparent text-[#a1a1aa]"}`}>
                {label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main>{children}</main>
      <DepositDialog open={depositOpen} onClose={() => setDepositOpen(false)} />
    </div>
  );
}
