# Files Guide — What to Keep / Skip

Use this when cleaning the GitHub repo or packing a release.

---

## Required for the product

| File | Action |
|------|--------|
| `Trade-Signals-Pro-v57.html` **or** `Trade-Signals-Pro-Final.html` | **Keep** — this is the entire app |
| `README.md` | **Keep** — main documentation |
| `QUICKSTART.md` | **Keep** — 60-second start guide |
| `NEWS-SOURCES.md` | **Keep** — API / feed reference |
| `ARCHITECTURE.md` | **Keep** — how the system is structured |
| `FILES.md` | **Keep** — this list |

---

## Optional

| File | When to keep | When to delete |
|------|--------------|----------------|
| `index.html` | You use GitHub Pages and want `/` to open the app | You only open the HTML locally or share the file directly |
| `worker.js` | You run a 24/7 VPS catch-up service | You only use the browser dashboard |
| VPS deploy scripts / Docker | Same as worker | Same as worker |
| Old HTML backups (`v56`, etc.) | Historical reference | Prefer one current final file to avoid confusion |

---

## Not needed for users of the dashboard

- Node / npm project files (`package.json`, `node_modules`) — unless you maintain `worker.js`
- Paid API keys
- Database
- Backend server (except optional worker)

---

## Suggested clean repo tree

```text
/
├── README.md
├── QUICKSTART.md
├── NEWS-SOURCES.md
├── ARCHITECTURE.md
├── FILES.md
├── Trade-Signals-Pro-Final.html    ← current app (rename from v57 if you want)
├── index.html                      ← optional (GitHub Pages entry)
└── worker.js                       ← optional (VPS only)
```

---

## GitHub Pages tip

If `index.html` is only a redirect, it can be as simple as:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=Trade-Signals-Pro-Final.html">
<title>Trade Signals Pro</title>
<p><a href="Trade-Signals-Pro-Final.html">Open Trade Signals Pro</a></p>
```

Or copy the full dashboard into `index.html` so the root URL is the app.

---

## Version naming

- Development copies: `Trade-Signals-Pro-v57.html`, `v57.2`, etc.
- Public / stable name: `Trade-Signals-Pro-Final.html`

Keep **one** “Final” file in the repo root so visitors are not confused by multiple versions.
