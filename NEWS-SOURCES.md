# News Sources Reference — Trade Signals Pro v57.2

All sources below are used **without paid API keys**.  
The browser loads them directly (or via a free public JSON converter).

---

## Active sources (v57.2)

### A. CryptoVision — `https://cryptocurrency.cv`

| Endpoint | Role | Typical items |
|----------|------|----------------|
| `/api/news?limit=10` | General headlines | ~3 on free tier |
| `/api/breaking` | Breaking wire | ~10 |
| `/api/news?category=bitcoin&limit=5` | BTC-focused | ~3 |
| `/api/news?category=ethereum&limit=5` | ETH-focused | ~3 |
| `/api/rss` | Aggregated RSS XML | Full feed |

- **CORS:** `Access-Control-Allow-Origin: *` (works in browser)  
- **Auth:** none  
- **Response fields used:** `articles[]` with `title`, `link`, `pubDate`, `source`  
- **Notes:** Free tier may cap list length. Still the most reliable keyless JSON source.

### B. Publisher RSS via rss2json

Converter: `https://api.rss2json.com/v1/api.json?rss_url=<encoded-rss-url>`

| Dashboard name | Original RSS URL |
|----------------|------------------|
| CoinTelegraph | `https://cointelegraph.com/rss` |
| CoinDesk | `https://www.coindesk.com/arc/outboundfeeds/rss/` |
| Decrypt | `https://decrypt.co/feed` |
| The Block | `https://www.theblock.co/rss.xml` |
| Google Crypto | `https://news.google.com/rss/search?q=bitcoin+OR+ethereum+OR+crypto+when:1d&hl=en-US&gl=US&ceid=US:en` |
| Google Markets | `https://news.google.com/rss/search?q=Federal+Reserve+OR+FOMC+OR+CPI+OR+bitcoin+ETF+when:1d&hl=en-US&gl=US&ceid=US:en` |

- **CORS:** allowed by rss2json  
- **Auth:** none for light use  
- **Response:** `{ status: "ok", items: [ { title, link, pubDate, ... } ] }`  
- **Notes:** Free public converter; do not hammer it. Dashboard spaces requests (45–70s gaps).

---

## How items are normalized

Every source is mapped through:

```text
title  ← title | headline | name
link   ← link | url | source_url | guid
ts     ← pubDate | publishedAt | published_at | published_on | date | ts | time | created_at
source ← source | source_name | publisher | fallback name
```

Timestamps accept:
- Unix seconds or milliseconds  
- ISO-8601 / RFC-2822 date strings (`pubDate`)

Items **without a real timestamp are discarded** (prevents old headlines from looking “new”).

---

## Intentionally not used (or soft-fail)

| Source | Reason |
|--------|--------|
| CryptoCompare News API | Often HTTP **401** without a paid key |
| COINOTAG JSON | No CORS headers in browser |
| Anonymous corsproxy.io | Keyless URLs disabled |
| Many allorigins / codetabs paths | Unreliable or down |
| CoinGecko `/news` | Pro-only |
| Direct fetch of most RSS | CORS blocked by publishers |

---

## Adding your own source

In the HTML `<script>` section, after existing `addNewsSource` calls:

```javascript
addNewsSource("News: MySource", 30000, async () => {
  const j = await (await fetchT("https://example.com/api/news", 8000)).json();
  const list = j.articles || j.items || [];
  return list.map(a => mapNewsItem(a, "MySource")).filter(Boolean);
});
```

Rules:
- Prefer APIs with **CORS `*`** or a working public JSON proxy  
- Always return an **array** of `toItem(...)` results (or `mapNewsItem`)  
- Failures are caught per-source — one dead feed does not stop the others  

For RSS only:

```javascript
addNewsSource("Feed: MyRSS", 60000, async () =>
  fetchRss2Json("https://example.com/feed.xml", "MyRSS")
);
```

---

## Feed Health panel

- Groups sources under **News Source**  
- Shows `ok / total working`  
- A source counts as OK when the last call succeeded (`okAt` set, `fails === 0`)  
- Failing sources are polled less often (backoff)

Healthy target: **most of 11 green**.  
Even 4–6 solid sources is enough for usable signals.

---

## Rate-limit friendly defaults (v57.2)

| Source group | Approx poll gap |
|--------------|-----------------|
| CryptoVision main / breaking | 8–10 s |
| CryptoVision BTC / ETH | 16–18 s |
| RSS via rss2json | 45–70 s |
| CryptoVision RSS XML | 30 s |

Do not lower these aggressively or free converters may throttle you.

---

## Related files

- `README.md` — full product overview  
- `QUICKSTART.md` — open and run in under a minute  
- `Trade-Signals-Pro-v57.html` — the app itself  
