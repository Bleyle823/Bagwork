"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { SessionView } from "@/lib/types";
import { onSessionUpdated } from "@/lib/session-sync";
import { requestWalletLogin } from "./appkit-bus";

export type SlipLeg = {
  questionId: string;
  outcomeId: string;
  title: string;
  name: string;
  priceTenths: number;
  color: string;
  badge: string;
  imageUrl?: string | null;
  side: "yes" | "no";
  venue?: "polymarket" | "kalshi";
  exclusionKeys?: string[];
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
const SessionContext = createContext<SessionView | null>(null);

export function useCombo() {
  const value = useContext(ComboContext);
  if (!value) throw new Error("Combo slip is only available in the app.");
  return value;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function useSession() {
  return useContext(SessionContext);
}

export function Providers({ session: initial, children }: { session: SessionView | null; children: React.ReactNode }) {
  const [legs, setLegs] = useState<SlipLeg[]>([]);
  const [stake, setStake] = useState("4");
  const [session, setSession] = useState<SessionView | null>(initial);

  useEffect(() => {
    setSession(initial);
  }, [initial?.accountId, initial?.address, initial?.cashMicro, initial?.email]);

  useEffect(() => {
    fetch("/api/session").catch(() => undefined);
  }, []);

  useEffect(() => {
    return onSessionUpdated(() => {
      void fetch("/api/session")
        .then((response) => response.json())
        .then((body) => {
          setSession(body.session ?? null);
        })
        .catch(() => undefined);
    });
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

  return (
    <SessionContext.Provider value={session}>
      <ComboContext.Provider value={combo}>
        <AuthContext.Provider value={() => requestWalletLogin()}>{children}</AuthContext.Provider>
      </ComboContext.Provider>
    </SessionContext.Provider>
  );
}