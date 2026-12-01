"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui";
import { postJson } from "@/lib/post";
import type { SessionView } from "@/lib/types";

export type SlipLeg = {
  questionId: string;
  outcomeId: string;
  title: string;
  name: string;
  priceTenths: number;
  color: string;
  badge: string;
  side: "yes" | "no";
};

type ComboApi = {
  legs: SlipLeg[];
  stake: string;
  setStake: (value: string) => void;
  add: (leg: SlipLeg) => void;
  replace: (legs: SlipLeg[]) => void;
  remove: (questionId: string) => void;
  clear: () => void;
};

const ComboContext = createContext<ComboApi | null>(null);
const AuthContext = createContext<() => void>(() => undefined);

export function useCombo() {
  const value = useContext(ComboContext);
  if (!value) throw new Error("Combo slip is only available in the app.");
  return value;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function Providers({ session, children }: { session: SessionView | null; children: React.ReactNode }) {
  const router = useRouter();
  const [legs, setLegs] = useState<SlipLeg[]>([]);
  const [stake, setStake] = useState("4");
  const [authOpen, setAuthOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    fetch("/api/session").catch(() => undefined);
  }, []);

  const combo = useMemo<ComboApi>(
    () => ({
      legs,
      stake,
      setStake,
      add(leg) {
        setLegs((current) => {
          const same = current.some((item) => item.questionId === leg.questionId && item.outcomeId === leg.outcomeId && item.side === leg.side);
          if (same) return current.filter((item) => item.questionId !== leg.questionId);
          return [...current.filter((item) => item.questionId !== leg.questionId), leg].slice(-5);
        });
      },
      replace(next) {
        setLegs(next.slice(0, 5));
      },
      remove(questionId) {
        setLegs((current) => current.filter((item) => item.questionId !== questionId));
      },
      clear() {
        setLegs([]);
      },
    }),
    [legs, stake],
  );

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const response = await postJson("/api/session", { displayName: name });
    const body = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(body.error ?? "Could not sign in.");
      return;
    }
    setAuthOpen(false);
    router.refresh();
  }

  return (
    <ComboContext.Provider value={combo}>
      <AuthContext.Provider value={() => setAuthOpen(true)}>
        {children}
        <Modal open={authOpen} title="Sign in" onClose={() => setAuthOpen(false)}>
          <p className="text-sm text-[#b7b7c2]">
            {process.env.NEXT_PUBLIC_PRIVY_APP_ID
              ? "Sign in with Privy. The embedded Solana wallet is the one that can enable trading on devnet."
              : "Privy is not configured, so this opens a devnet session in the app. Set NEXT_PUBLIC_PRIVY_APP_ID to use an embedded wallet. Nothing here is a mainnet deposit."}
          </p>
          <form onSubmit={signIn} className="mt-4 space-y-3">
            <label className="block text-sm">
              Display name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                minLength={3}
                maxLength={20}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2"
                placeholder="nora"
              />
            </label>
            {error ? <p className="text-sm text-[#ff8d97]">{error}</p> : null}
            <button type="submit" disabled={pending} className="w-full rounded-full bg-[#ff5a1f] py-3 font-medium text-white disabled:opacity-60">
              {pending ? "Creating wallet…" : process.env.NEXT_PUBLIC_PRIVY_APP_ID ? "Continue" : "Create devnet session"}
            </button>
          </form>
          {session ? <p className="mt-3 text-xs text-[#8d8d98]">Signed in as {session.displayName}. Creating another wallet starts a fresh balance.</p> : null}
        </Modal>
      </AuthContext.Provider>
    </ComboContext.Provider>
  );
}
