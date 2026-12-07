"use client";

import { useEffect, useRef } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { venueOnlyBook } from "@/lib/venue-book";

type Level = { price: number; qty: number };
type BookRow = { outcome_id: string; bids: unknown; asks: unknown; mid_tenths: number | null };
type TradeRow = { id: string; outcome_id: string; side: string | null; price_tenths: number; size_micro: number; ts: string };

function levels(raw: unknown): Level[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row) => {
      const item = row as { price?: number; qty?: number };
      if (typeof item.price !== "number" || typeof item.qty !== "number") return null;
      return { price: item.price, qty: item.qty };
    })
    .filter((row): row is Level => row !== null);
}

export function useMarketRealtime(
  outcomeIds: string[],
  onBooks: (books: Record<string, { bids: Level[]; asks: Level[] }>, mids: Record<string, number>) => void,
  onTapeInsert: (row: TradeRow) => void,
) {
  const onBooksRef = useRef(onBooks);
  const onTapeRef = useRef(onTapeInsert);
  onBooksRef.current = onBooks;
  onTapeRef.current = onTapeInsert;

  const idsKey = outcomeIds.join(",");

  useEffect(() => {
    const supabase = supabaseBrowser();
    if (!supabase || outcomeIds.length === 0) return;

    const filter = `outcome_id=in.(${outcomeIds.join(",")})`;
    const channel = supabase
      .channel(`market-live-${idsKey.slice(0, 80)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "book_snapshots", filter },
        (payload) => {
          const row = (payload.new ?? payload.old) as BookRow | null;
          if (!row?.outcome_id) return;
          const bids = levels(row.bids);
          const asks = levels(row.asks);
          const mid = row.mid_tenths ?? 0;
          onBooksRef.current(
            { [row.outcome_id]: venueOnlyBook({ mid, bids, asks }, undefined) },
            { [row.outcome_id]: mid },
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "venue_trades", filter },
        (payload) => onTapeRef.current(payload.new as TradeRow),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [idsKey, outcomeIds]);
}