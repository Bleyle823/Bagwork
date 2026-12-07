-- Supabase Realtime + anon read for public market tables (idempotent).

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.book_snapshots;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.venue_trades;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.candles;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.book_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bagwork_anon_read_book_snapshots ON public.book_snapshots;
CREATE POLICY bagwork_anon_read_book_snapshots ON public.book_snapshots
  FOR SELECT TO anon
  USING (true);

DROP POLICY IF EXISTS bagwork_anon_read_venue_trades ON public.venue_trades;
CREATE POLICY bagwork_anon_read_venue_trades ON public.venue_trades
  FOR SELECT TO anon
  USING (true);

DROP POLICY IF EXISTS bagwork_anon_read_candles ON public.candles;
CREATE POLICY bagwork_anon_read_candles ON public.candles
  FOR SELECT TO anon
  USING (true);

GRANT SELECT ON public.book_snapshots TO anon;
GRANT SELECT ON public.venue_trades TO anon;
GRANT SELECT ON public.candles TO anon;