/** Polymarket (or optional Kalshi) L2 only. Never merge a house ladder. */

export type VenueLevel = { price: number; qty: number };

export type VenueBook = {
  bids: VenueLevel[];
  asks: VenueLevel[];
};

export function venueOnlyBook(
  snap?: { bids?: VenueLevel[]; asks?: VenueLevel[]; mid?: number | null } | null,
  fallback?: { bids?: VenueLevel[]; asks?: VenueLevel[] } | null,
): VenueBook {
  const live = snap?.bids?.length || snap?.asks?.length ? snap : fallback;
  return {
    bids: (live?.bids ?? []).slice(0, 8).map((row) => ({ price: row.price, qty: row.qty })),
    asks: (live?.asks ?? []).slice(0, 8).map((row) => ({ price: row.price, qty: row.qty })),
  };
}
