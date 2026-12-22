# Architecture — Trade Signals Pro

Single-file Progressive Web-style dashboard.  
One HTML document contains CSS, markup, and all logic.

---

## High-level flow

```
┌─────────────────────────────────────────────────────────┐
│  Browser tab                                             │
│                                                          │
│  WebSocket ──► Binance / Bybit prices ──► state.prices   │
│                                                          │
│  fetch() ────► News APIs / RSS2JSON ──► state.rawNews    │
│                     │                                    │
│                     ▼                                    │
│              score + credibility                         │
│                     │                                    │
│                     ▼                                    │
│              priceConfirm() + MTF gates                  │
│                     │                                    │
│                     ▼                                    │
│              state.news (verified signals)               │
│                     │                                    │
│                     ▼                                    │
│         UI render + paper trade + agents                 │
│                                                          │
│  localStorage ◄── persist seen news, trades, settings    │
└─────────────────────────────────────────────────────────┘
```

Optional (not required):

```
VPS worker.js  ──stores snapshot──►  dashboard catch-up on open
```

---

## Core modules (inside the HTML script)

| Area | Responsibility |
|------|----------------|
| Storage helpers | `localStorage` get/set wrappers |
| Markets | Symbol lists (crypto + gold) |
| Price layer | WS connect, reconnect, REST fallback, order-flow hints |
| Indicators | EMA, RSI, ATR, ADX, VWAP, multi-timeframe matrix |
| Patterns | Candle shape detection + context filters |
| News fetch | `addNewsSource`, `fetchCvNews`, `fetchRss2Json`, relays |
| News pipeline | `toItem`, scoring, target mapping, `verifyNews` |
| Agents | Autonomous pattern / news decisions |
| Calendar | Macro event list + countdown |
| Paper trading | Lock signal, live P&L, equity |
| Health | Per-source OK/fail + LED summary |
| UI | Tabs, cards, toasts, theme, focus mode |

---

## State (simplified)

- `state.prices` — last prices / ticks per symbol  
- `state.rawNews` — ingested headlines  
- `state.news` — verified trade candidates  
- `state.mtf` — multi-timeframe bias per symbol  
- `state.pats` — pattern setups  
- `state.seenNews` — dedupe set (persisted)  
- Paper trade list + equity (persisted)

---

## Why single-file

- Zero build tooling  
- Easy to host on GitHub Pages or open from disk  
- Easy to share one file  
- All logic visible and editable in one place  

Trade-off: large file (~250KB+). Still fine for modern browsers.

---

## Security notes

- No secrets required for default mode  
- If you add a private API key later, **do not** commit it; inject via local config or a tiny backend  
- Worker URL (if used) should be HTTPS  

---

## Performance notes

- News sources run on staggered timers with backoff on failure  
- Price UI updates are throttled (RAF / batching where used)  
- Verification runs on a limited slice of recent headlines to stay responsive  

---

## Extending

1. **New market** — extend `MARKETS` and ensure WS/REST symbols match.  
2. **New news API** — `addNewsSource` + `mapNewsItem` (see `NEWS-SOURCES.md`).  
3. **Stricter gates** — tighten `priceConfirm` / MTF checks in `verifyNews`.  
4. **Always-on** — optional `worker.js` on a VPS; dashboard remains the UI.  
