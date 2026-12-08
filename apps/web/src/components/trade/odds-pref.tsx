"use client";

import { useEffect, useState } from "react";
import { formatQuote } from "@/lib/money";

const KEY = "bagwork-odds";
export type OddsStyle = "us" | "uk";

export function readOdds(): OddsStyle {
  if (typeof window === "undefined") return "us";
  return window.localStorage.getItem(KEY) === "uk" ? "uk" : "us";
}

export function writeOdds(next: OddsStyle) {
  window.localStorage.setItem(KEY, next);
  window.dispatchEvent(new Event("bagwork-odds"));
}

export function useOdds(): [OddsStyle, (next: OddsStyle) => void] {
  const [odds, setOdds] = useState<OddsStyle>("us");
  useEffect(() => {
    const sync = () => setOdds(readOdds());
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("bagwork-odds", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("bagwork-odds", sync);
    };
  }, []);
  return [
    odds,
    (next) => {
      writeOdds(next);
      setOdds(next);
    },
  ];
}

export function OddsText({ tenths }: { tenths: number }) {
  const [odds] = useOdds();
  return <>{formatQuote(tenths, odds)}</>;
}
