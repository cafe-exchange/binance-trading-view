# Trading View: developer notes

A real-time chart viewer for Binance (Spot and USDⓈ-M Futures). The UI follows the QuantVPS style, and the feature set is close to Binance's own trading page. View only: no API key and no order placement.

## Run

```bash
bun install
bun run dev        # http://localhost:5173
bun run test       # unit tests: indicators + order book sync
bun run build      # tsc + vite build → dist/
```

Links can be shared as `#<market>/<SYMBOL>/<interval>`, for example `http://localhost:5173/#futures/BNBUSDT/1m`.

## Deploy (GitHub Pages)

Every push to `main` runs `.github/workflows/deploy.yml`: tests, build, then deploy of `dist/`.
The site is then served at `https://<user>.github.io/<repo>/`.

### One-time setup

1. Open the repo's **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions** (not "Deploy from a branch").
3. In the **Actions** tab, select **Deploy to GitHub Pages** and click **Run workflow** (or push any commit).
4. When it finishes, open the site with **Cmd+Shift+R** (Windows: Ctrl+Shift+R), because GitHub Pages lets browsers cache for 10 minutes.

### `index.tsx` 404 when opening the site

If the console shows `Failed to load resource: 404` for `index.tsx`, Pages is serving the raw source instead of the build.
The Source is still **Deploy from a branch**. On every push, the default "pages build and deployment" run then finishes after the workflow and overwrites `dist/` with the source `index.html` (`<script src="/src/index.tsx">`).
Fix: switch the Source to **GitHub Actions** as in step 2 above, then re-run the workflow.

Quick check of what is deployed:

```bash
curl -s https://<user>.github.io/<repo>/ | grep '<script'
# Good:  <script type="module" crossorigin src="./assets/index-xxxx.js">
# Bad:   <script type="module" src="/src/index.tsx">
```

## Features

- **Real-time candlesticks**: 12 intervals (1m → 1W). Drag the chart left to load more history. A last-price pill shows the time left in the candle; the crosshair pill shows `% · price`.
- **Order-book heatmap**: a pixel grid behind the candles, asks in grey and bids in lime. Each candle keeps its own liquidity snapshot, recorded every second.
- **Indicators**: MA, EMA, BOLL (overlays); VOL, MACD, RSI (separate panes). Parameters are editable.
- **Drawing tools**: trend line, ray, horizontal/vertical line, rectangle, Fibonacci, price/time measure. Drag to move, `Delete` to remove, `Esc` to cancel. Drawings are saved per symbol.
- **Order book**: a local book built from a snapshot plus the diff stream (`@depth@100ms`), following Binance's sync rules. Price grouping (×1/×10/×100/×1000 tick) and bids/asks/both modes.
- **Depth chart**, **recent trades** (aggTrade), **24h stats**. Futures also shows Mark, Index, Funding with countdown, and Open Interest.
- Symbol search (filter by quote asset, ★ favorites). The footer shows the REST ping round-trip to Binance.

## Architecture

| Path | Contents |
|---|---|
| `src/api/` | REST (with fallback hosts for Spot) and `Stream`, a WebSocket that reconnects with backoff |
| `src/data/session.ts` | One session per (market, symbol, interval): sockets, order book, timers, `dispose()` |
| `src/data/orderbook.ts` | Local order book and price grouping |
| `src/chart/` | `ChartController` (lightweight-charts v5); primitives `Heatmap`, `PriceTag`, `drawings/` |
| `src/indicators/` | SMA/EMA/BOLL/MACD/RSI in plain TypeScript |
| `src/components/` | SolidJS UI |

Futures WebSocket note: Binance split the endpoints. Kline, aggTrade, ticker and markPrice go through `wss://fstream.binance.com/market/stream`, while depth goes through `/public/stream`. The old `/stream` endpoint now only returns depth.

Performance: high-frequency data goes straight into the chart (`series.update`) without passing through reactivity. Order book and trade updates are batched once per frame (`requestAnimationFrame`). The heatmap builds its `Path2D` once and rebuilds only when the view or the data changes.

Futures `exchangeInfo` is about 1.2 MB, so candles render first with a guessed price precision; the real tick size is applied when it arrives, and the parsed table is cached in localStorage for 6 hours.

Imports use the `@/` alias (points to `src/`).
