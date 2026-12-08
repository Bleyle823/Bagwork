"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/mark";
import { Modal } from "@/components/ui";
import { explorerAccount } from "@/lib/explorer";
import { formatUsd } from "@/lib/money";
import type { SessionView } from "@/lib/types";
import { ChainPill } from "./demo-strip";
import { pauseSessionSync, requestWalletDisconnect } from "./appkit-bus";
import { notifySessionUpdated, onSessionUpdated } from "@/lib/session-sync";
import { DepositDialog } from "./deposit";
import { useAuth, useSession } from "./state";

const tabs = [
  ["/markets", "All"],
  ["/combo", "Combos"],
  ["/sports", "Sports"],
  ["/esports", "Esports"],
  ["/crypto", "Crypto"],
  ["/economics", "Economics"],
  ["/finance", "Finance"],
];

export function Shell({ children }: { session?: SessionView | null; children: React.ReactNode }) {
  const session = useSession();
  const pathname = usePathname();
  const openAuth = useAuth();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [cashMicro, setCashMicro] = useState(session?.cashMicro ?? 0);
  const combo = pathname.startsWith("/combo");

  useEffect(() => {
    setCashMicro(session?.cashMicro ?? 0);
  }, [session?.cashMicro]);

  function pullSession() {
    void fetch("/api/session")
      .then((response) => response.json())
      .then((body) => {
        if (typeof body.session?.cashMicro === "number") setCashMicro(body.session.cashMicro);
      })
      .catch(() => undefined);
  }

  function signOut() {
    void (async () => {
      pauseSessionSync(true);
      setMenuOpen(false);
      setCashMicro(0);
      try {
        await fetch("/api/session", { method: "DELETE" });
        notifySessionUpdated();
        await Promise.race([
          requestWalletDisconnect(),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      } finally {
        pauseSessionSync(false);
        notifySessionUpdated();
      }
    })();
  }

  useEffect(() => {
    if (!session) return;
    pullSession();
  }, [menuOpen, session?.accountId]);

  useEffect(() => onSessionUpdated(pullSession), []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const text = query.trim();
    const base = combo ? "/combo" : "/markets";
    router.push(text ? `${base}?q=${encodeURIComponent(text)}` : base);
    setSearchOpen(false);
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#1a1a1a] text-[#f4f4f5]">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#1a1a1a]">
        <div className="flex h-14 items-center gap-4 px-4">
          <Link href="/markets" aria-label="Bagwork markets" className="shrink-0">
            <Wordmark className="text-[13px]" />
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-4 text-sm text-[#c8c8d0]">
            <Link href="/markets" className={pathname.startsWith("/markets") || pathname === "/" ? "text-white" : "hover:text-white"}>
              Markets
            </Link>
            <Link href="/portfolio" className={pathname.startsWith("/portfolio") ? "text-white" : "hover:text-white"}>
              Portfolio
            </Link>
            <Link href="/social" className={pathname.startsWith("/social") || pathname.startsWith("/traders") ? "text-white" : "hover:text-white"}>
              Social
            </Link>
            {combo ? (
              <Link href="/markets" aria-label="Leave Combo" className="inline-flex items-center gap-1.5 rounded-full bg-[#2a2448] px-3 py-1 text-sm text-white">
                <ComboGlyph />
                Combo
                <span aria-hidden className="text-[#b7b3d6]">×</span>
              </Link>
            ) : null}
          </nav>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="mx-auto flex h-9 min-w-0 max-w-md flex-1 items-center justify-between rounded-full bg-[#272727] px-4 text-sm text-[#8e8e98]"
          >
            <span className="truncate">{combo ? "Search markets you can combine" : "Search markets and traders..."}</span>
            <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-[#a1a1aa]">⌘K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <ChainPill />
            <div className="relative">
              <button type="button" aria-label="Language" onClick={() => setLangOpen((open) => !open)} className="grid h-9 w-9 place-items-center rounded-full text-[#c8c8d0] hover:bg-white/5">
                <Globe />
              </button>
              {langOpen ? (
                <div className="absolute right-0 top-11 z-40 w-36 rounded-xl border border-white/10 bg-[#1c1c20] p-1 text-sm shadow-xl">
                  <p className="rounded-lg bg-white/10 px-3 py-2">English</p>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => (session ? setDepositOpen(true) : openAuth())}
              className="rounded-full bg-[#7c6bff] px-4 py-1.5 text-sm font-medium text-white"
            >
              Deposit
            </button>
            {session ? (
              <div className="relative">
                <button type="button" aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen((open) => !open)} className="max-w-[280px] truncate rounded-full bg-[#272727] px-3 py-1.5 text-sm">
                  Test USDC {formatUsd(cashMicro)} · {session.email ?? session.displayName}
                </button>
                {menuOpen ? (
                  <div role="menu" className="absolute right-0 top-11 z-40 w-80 rounded-xl bg-[#272727] p-2 shadow-xl">
                    <div className="flex items-center gap-2 px-2 py-2">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#3a3a42] text-[11px]">{(session.email ?? session.displayName).slice(0, 2).toUpperCase()}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{session.email ?? session.displayName}</span>
                        {session.email && session.email !== session.displayName ? (
                          <span className="block truncate text-xs text-[#8e8e98]">{session.displayName}</span>
                        ) : null}
                        <span className="block text-xs text-[#8e8e98]">Test USDC {formatUsd(cashMicro)}</span>
                      </span>
                    </div>
                    <div className="mx-2 mb-2 rounded-lg bg-black/25 px-2 py-2">
                      <a href={explorerAccount(session.address)} target="_blank" rel="noreferrer" className="block break-all font-mono text-[11px] leading-4 text-[#d7d7de] hover:text-white">
                        {session.address}
                      </a>
                      <button
                        type="button"
                        className="mt-2 text-xs text-[#c4b6ff]"
                        onClick={() => {
                          void navigator.clipboard.writeText(session.address).then(() => {
                            setCopied(true);
                            window.setTimeout(() => setCopied(false), 1500);
                          });
                        }}
                      >
                        {copied ? "Copied" : "Copy address"}
                      </button>
                    </div>
                    <Link href="/portfolio" role="menuitem" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2 py-2 text-sm hover:bg-white/5">
                      Portfolio
                    </Link>
                    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setDepositOpen(true); }} className="block w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-white/5">
                      Deposit
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="block w-full rounded-lg px-2 py-2 text-left text-sm text-[#8e8e98] hover:bg-white/5"
                      onClick={signOut}
                    >
                      Sign out
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <span id="bagwork-sign-in" className={session ? "hidden" : "relative z-40 inline-flex"} />
          </div>
        </div>
        {combo ? null : (
          <nav aria-label="Categories" className="flex w-full max-w-[100vw] gap-5 overflow-x-auto px-4 text-sm">
            {tabs.map(([href, label]) => {
              const active = href === "/markets" ? pathname === "/markets" || pathname.startsWith("/markets/") : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 ${active ? "border-white text-white" : "border-transparent text-[#a1a1aa] hover:text-white"}`}
                >
                  {label === "Combos" ? <ComboGlyph /> : null}
                  {label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>
      <main>{children}</main>
      <DepositDialog open={depositOpen} onClose={() => setDepositOpen(false)} />
      <Modal open={searchOpen} title={combo ? "Search combos" : "Search"} onClose={() => setSearchOpen(false)}>
        <form onSubmit={submitSearch}>
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={combo ? "Search markets you can combine" : "Search markets and traders..."}
            aria-label={combo ? "Search markets you can combine" : "Search markets and traders"}
            className="w-full rounded-xl border border-white/10 bg-[#1a1a1e] px-4 py-3 text-sm outline-none"
          />
        </form>
      </Modal>
    </div>
  );
}

function Globe() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.8 3.8 5.8 3.8 9s-1.3 6.2-3.8 9c-2.5-2.8-3.8-5.8-3.8-9S9.5 5.8 12 3Z" />
    </svg>
  );
}

function ComboGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <path d="M3 8h10M8 3v10" />
      <circle cx="8" cy="8" r="6.2" />
    </svg>
  );
}
