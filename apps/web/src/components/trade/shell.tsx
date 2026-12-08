"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/mark";
import { SiteFooter } from "@/components/site-footer";
import { Modal } from "@/components/ui";
import { explorerAccount } from "@/lib/explorer";
import { formatUsd } from "@/lib/money";
import type { SessionView } from "@/lib/types";
import { ChainPill } from "./demo-strip";
import { pauseSessionSync, requestWalletDisconnect } from "./appkit-bus";
import { notifySessionUpdated, onSessionUpdated } from "@/lib/session-sync";
import { DepositDialog } from "./deposit";
import { useOdds, type OddsStyle } from "./odds-pref";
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [odds, setOdds] = useOdds();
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
    if (!menuOpen) return;
    function close(event: MouseEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest("[data-account-menu]")) return;
      setMenuOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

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
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#1a1a1a] text-[#f4f4f5]">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#1a1a1a]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 lg:flex-nowrap">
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
            className="order-last flex h-9 w-full min-w-0 items-center justify-between rounded-full bg-[#272727] px-4 text-sm text-[#8e8e98] lg:order-none lg:mx-auto lg:w-auto lg:max-w-md lg:flex-1"
          >
            <span className="truncate">{combo ? "Search markets you can combine" : "Search markets and traders..."}</span>
            <kbd className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-[#a1a1aa]">⌘K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <ChainPill />
            <button
              type="button"
              onClick={() => (session ? setDepositOpen(true) : openAuth())}
              className="rounded-full bg-[#7c6bff] px-4 py-1.5 text-sm font-medium text-white"
            >
              Deposit
            </button>
            {session ? (
              <div className="relative" data-account-menu>
                <button type="button" aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen((open) => !open)} className="max-w-[280px] truncate rounded-full bg-[#272727] px-3 py-1.5 text-sm">
                  Test USDC {formatUsd(cashMicro)} · {session.displayName || session.email}
                </button>
                {menuOpen ? (
                  <AccountMenu
                    session={session}
                    copied={copied}
                    odds={odds}
                    onCopy={() => {
                      void navigator.clipboard.writeText(session.address).then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1500);
                      });
                    }}
                    onNavigate={() => setMenuOpen(false)}
                    onDeposit={() => {
                      setMenuOpen(false);
                      setDepositOpen(true);
                    }}
                    onOdds={setOdds}
                    onSignOut={signOut}
                  />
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
      <main className="flex-1">{children}</main>
      <SiteFooter />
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

function traderHandle(session: SessionView) {
  const name = session.displayName?.trim() ?? "";
  if (!name || name.includes("@") || !/^[\w .'-]{2,24}$/.test(name)) return null;
  return name;
}

function shorten(address: string) {
  if (address.length <= 12) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

function AccountMenu({
  session,
  copied,
  odds,
  onCopy,
  onNavigate,
  onDeposit,
  onOdds,
  onSignOut,
}: {
  session: SessionView;
  copied: boolean;
  odds: OddsStyle;
  onCopy: () => void;
  onNavigate: () => void;
  onDeposit: () => void;
  onOdds: (next: OddsStyle) => void;
  onSignOut: () => void;
}) {
  const handle = traderHandle(session);
  const name = session.displayName || session.email || "Account";
  return (
    <div role="menu" className="absolute right-0 top-12 z-40 w-[320px] rounded-2xl bg-[#1c1c1e] p-2 text-sm shadow-2xl">
      <div className="flex items-center gap-3 px-2 py-2">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#3a3a42] text-xs font-medium">{name.slice(0, 2).toUpperCase()}</span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{name}</span>
          {session.email ? <span className="block truncate text-xs text-[#9a9aa6]">{session.email}</span> : null}
        </span>
      </div>
      <div className="mx-2 mb-2 flex items-center gap-2 rounded-full bg-black/40 px-3 py-1.5">
        <a href={explorerAccount(session.address)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-xs text-[#d7d7de] hover:text-white">
          {shorten(session.address)}
        </a>
        <button type="button" onClick={onCopy} className="text-xs text-[#c4b6ff]" aria-label="Copy address">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <MenuLink href="/portfolio" icon={<PortfolioIcon />} label="Portfolio" onClick={onNavigate} />
      <MenuButton icon={<DepositIcon />} label="Deposit" onClick={onDeposit} />
      {handle ? <MenuLink href={`/traders/${encodeURIComponent(handle)}`} icon={<ProfileIcon />} label="Profile" onClick={onNavigate} /> : null}
      <div className="flex h-11 items-center gap-3 rounded-xl px-3 text-[#d7d7de]">
        <Globe />
        <span className="flex-1">Language</span>
        <span className="text-[#9a9aa6]">English</span>
      </div>
      <div className="flex h-11 items-center gap-3 rounded-xl px-3">
        <OddsIcon />
        <span className="flex-1">Odds</span>
        <span className="flex rounded-lg bg-black/40 p-0.5 text-xs" role="group" aria-label="Odds">
          <button type="button" aria-pressed={odds === "us"} onClick={() => onOdds("us")} className={`rounded-md px-2 py-1 ${odds === "us" ? "bg-[#2c2c32] text-white" : "text-[#9a9aa6]"}`}>
            American
          </button>
          <button type="button" aria-pressed={odds === "uk"} onClick={() => onOdds("uk")} className={`rounded-md px-2 py-1 ${odds === "uk" ? "bg-[#2c2c32] text-white" : "text-[#9a9aa6]"}`}>
            UK
          </button>
        </span>
      </div>
      <button type="button" role="menuitem" onClick={onSignOut} className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[#ff8d97] hover:bg-white/5">
        <SignOutIcon />
        Disconnect
      </button>
    </div>
  );
}

function MenuLink({ href, icon, label, onClick }: { href: string; icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <Link href={href} role="menuitem" onClick={onClick} className="flex h-11 items-center gap-3 rounded-xl px-3 hover:bg-white/5">
      {icon}
      {label}
    </Link>
  );
}

function MenuButton({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-white/5">
      {icon}
      {label}
    </button>
  );
}

function PortfolioIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function DepositIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M12 3v12M7 11l5 5 5-5" />
      <path d="M4 21h16" />
    </svg>
  );
}

function ProfileIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <circle cx="12" cy="8" r="3.2" />
      <path d="M5 19.2c1.4-3 3.8-4.4 7-4.4s5.6 1.4 7 4.4" />
    </svg>
  );
}

function OddsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M7 7h.01M17 17h.01M7 17 17 7" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M10 7V5a2 2 0 0 1 2-2h7v18h-7a2 2 0 0 1-2-2v-2" />
      <path d="M4 12h11M12 8l4 4-4 4" />
    </svg>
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
