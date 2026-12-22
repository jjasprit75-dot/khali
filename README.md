# Trade Signals Pro — Multi-API Accuracy Edition

Single-file crypto & gold trading signal dashboard.  
Runs entirely in the browser — **no account, no paid API keys, no backend required**.

**Version:** v57.2  
**File:** `Trade-Signals-Pro-v57.html` (or `Trade-Signals-Pro-Final.html`)

---

## What it does

| Feature | Description |
|--------|-------------|
| Live prices | Binance + Bybit WebSocket (spot) with REST fallback |
| Multi-timeframe confluence | EMA / RSI / ATR / ADX / session VWAP across 5m → 4h |
| News → trade pipeline | Fetches headlines, scores credibility, checks price confirmation, outputs LONG / SHORT / NO TRADE |
| Candle patterns | Engulfing, pin bars, stars, harami, etc. with context filters |
| Autonomous agents | Pattern agent + news agent with gates and R:R awareness |
| Economic calendar | Upcoming macro events with countdowns |
| Paper trading | Lock a signal, track live P&L, equity curve |
| Position size (INR) | Risk-based size calculator |
| Alerts | Toasts, optional siren, browser notifications |
| Persistence | `localStorage` for state, seen news, raw headlines, trades |

Everything is **local-first**. Close the tab and reopen later — state is restored from the browser.

---

## Quick start

1. Download / open `Trade-Signals-Pro-v57.html` in Chrome, Edge, or Firefox.
2. Wait a few seconds for WebSockets and the first news poll.
3. Use **Scan News Now** if the feed looks empty.
4. Check **Feed Health** — aim for most sources green.

No install. No Node. No API keys for the default setup.

**Hard refresh after updates:** `Ctrl+Shift+R` (Windows/Linux) or `Cmd+Shift+R` (Mac).

---

## Repo layout — what you need vs skip

| File | Needed? | Purpose |
|------|---------|---------|
| `Trade-Signals-Pro-Final.html` / `Trade-Signals-Pro-v57.html` | **Yes** | Full dashboard (the product) |
| `index.html` | Only for GitHub Pages | Optional redirect so the site root opens the app |
| `worker.js` | **No for normal use** | Optional Node worker for 24/7 background scanning on a VPS |
| `README.md` | Docs only | This file |
| VPS / cloud server | **No** | Only if you want always-on background collection while the browser is closed |

### When you might want `worker.js`

- You leave the PC/browser closed for hours and still want a backlog of headlines/signals when you return.
- You run a small always-on VPS and point the dashboard’s optional server URL at it.

For day-to-day use with the tab open (or reopened often), **the HTML file alone is enough**.

---

## Data sources (free / keyless)

### Live prices
- **Binance** WebSocket `aggTrade` + `miniTicker` (+ REST fallback)
- **Bybit** WebSocket spot (+ REST fallback)

### News (v57.2 stack)

| Source | Type | Notes |
|--------|------|--------|
| CryptoVision (`cryptocurrency.cv`) | JSON API | CORS `*`, no key. Main + Breaking + BTC + ETH categories. Free tier may cap item count. |
| CryptoVision RSS | XML | Direct from same host |
| CoinTelegraph | RSS → JSON | Via `api.rss2json.com` |
| CoinDesk | RSS → JSON | Via `api.rss2json.com` |
| Decrypt | RSS → JSON | Via `api.rss2json.com` |
| The Block | RSS → JSON | Via `api.rss2json.com` |
| Google News (crypto) | RSS → JSON | Via `api.rss2json.com` |
| Google News (markets / macro) | RSS → JSON | Via `api.rss2json.com` |

**Removed / soft-failed (no longer reliable free):**
- CryptoCompare news (often HTTP 401 without paid key)
- Anonymous CORS proxies (`corsproxy.io` keyless, many allorigins/codetabs failures)
- Direct browser fetch of most publisher RSS (blocked by CORS)

### Why news was broken before (and what fixed it)

1. **Timestamp bug** — CryptoVision returns `pubDate` (ISO). Older code only read `published_at` / `ts`, so every item got `ts = 0` and was dropped.
2. **Dead free CORS proxies** — RSS feeds could not load in the browser.
3. **Fix** — robust date parser + CryptoVision direct + **rss2json** for publisher feeds.

---

## How the news → signal pipeline works

```
Fetch sources (parallel, rate-limited)
        ↓
Normalize title / link / timestamp / publisher
        ↓
Credibility + keyword scoring (bullish / bearish / macro / gold)
        ↓
Map headline → target market (BTC, ETH, gold, etc.)
        ↓
Price confirmation (live moves, multi-timeframe trend gates)
        ↓
Output: LONG / SHORT / NO TRADE + score + note
```

Strict gates intentionally prefer **fewer, higher-quality** signals over spam.

---

## UI map (main areas)

- **Header** — page switch (crypto / gold), theme, focus mode, connection LEDs  
- **Bias / confluence** — multi-timeframe direction summary  
- **Signals** — verified news trades + pattern setups  
- **News feed** — raw + scored headlines  
- **Agents** — autonomous pattern / news agent board  
- **Calendar** — macro events  
- **Paper trades** — locked positions + P&L  
- **Feed Health** — per-source OK / fail counts (News Source group)  
- **Position size** — INR risk calculator  

---

## Optional: VPS background worker

**Not required** for the dashboard to work.

If you still want 24/7 collection:

1. Deploy `worker.js` on any small Node host (VPS, Railway, Render, etc.).
2. Worker polls prices + news and stores a snapshot.
3. Dashboard can call your worker URL on open to “catch up” after a long offline period.

Without a worker:
- Tab open → live scan continues.
- Tab closed → state stays in `localStorage`; next open refreshes from live APIs.

---

## GitHub Pages (optional)

1. Put `Trade-Signals-Pro-Final.html` (or the v57 file) in the repo.
2. Optionally set `index.html` to redirect or embed that file.
3. Enable **Settings → Pages → Deploy from branch**.

No build step. Static HTML only.

---

## Troubleshooting

| Symptom | What to try |
|---------|-------------|
| News empty / “0 working” | Hard refresh. Open **Feed Health**. Wait 15–30s or click **Scan News Now**. |
| Only some news sources green | Normal if one RSS converter or category is rate-limited. CryptoVision + 2–3 RSS is enough. |
| Prices stuck / red LED | Check network. Binance/Bybit WS may be blocked on some networks; REST fallback should still update. |
| Old headlines repeating | Clear site data for the page, or clear `localStorage` keys used by the app, then reload. |
| CORS errors in console | Expected for blocked direct RSS. App should use CryptoVision + rss2json paths instead. |
| CryptoCompare errors | Ignore — optional source; free tier often returns 401. |

**Browser console (F12)** — red errors mentioning a specific host help pinpoint a single dead source.

---

## Privacy & risk

- No login. No telemetry server required.
- Data stays in your browser (`localStorage` + in-memory state).
- **Not financial advice.** Signals are research tools. Paper trade first. You are responsible for any live trading decisions.

---

## Changelog (recent)

### v57.2
- News stack rebuilt for 2026 free-tier reality
- CryptoVision primary (CORS-friendly)
- Publisher RSS via rss2json (replaces dead anonymous proxies)
- Fixed `pubDate` / ISO timestamp parsing (main “news not working” bug)
- Removed reliance on CryptoCompare free news
- Cleaner Feed Health counting for news sources

### v57.1
- Initial CryptoVision integration and timestamp parser

---

## License / credit

Use and modify freely for personal or educational purposes.  
Dashboard: Trade Signals Pro · Multi-API Accuracy Edition.

---

## One-line summary

**Open the HTML file → live prices + multi-source news + gated signals. No VPS, no keys, no install.**
