# Live Polymarket + Kalshi catalog (slim)

Same public APIs the Polymarket MCP (Gamma/CLOB) and Kalshi MCP (Trade API v2) wrap. Do not ingest every open ticker.

## Catalog
- Keep only **unexpired** events (`endDate` / `close_time` > now). Gamma still lists some `closed=false` rows after resolution — drop them.
- Liquidity floor: Polymarket `volume24hr ≥ $5k` or `volume ≥ $25k`; Kalshi event volume ≥ $100.
- Caps: 3 events per Polymarket tag, 2 per Kalshi series, **40** total. Indexer prunes anything not in that set (unless a user still holds it).
- Hot books/candles stream the open set (not only `featured`).

## Product
- Hero slides: Framer Motion + live prices from `/api/v1/featured`.
- Charts: venue candles, draw-in, hover crosshair + percent.
- Logos: allow Polymarket/Kalshi S3 hosts; badge fallback if the image 404s.
