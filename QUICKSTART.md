# Quick Start — Trade Signals Pro

## 60-second setup

1. Open `Trade-Signals-Pro-v57.html` in Chrome / Edge / Firefox  
2. Wait ~10 seconds for prices + first news poll  
3. Optional: click **Scan News Now**  
4. Check **Feed Health** (News Source should show most feeds working)

Done. No install, no API keys, no server.

---

## What you need

- Modern browser  
- Internet (for Binance/Bybit + news APIs)  
- The single HTML file  

## What you do **not** need

- Node / npm  
- VPS or `worker.js`  
- Paid API keys  
- GitHub Pages (only if you want a public URL)

---

## After updating the file

Always **hard refresh**:

- Windows / Linux: `Ctrl + Shift + R`  
- Mac: `Cmd + Shift + R`

Or close the tab and open the new file again.

---

## If news looks empty

1. Hard refresh  
2. Wait 20–30 seconds  
3. Click **Scan News Now**  
4. Open **Feed Health** — note how many News sources are green  
5. If still empty: F12 → Console → copy any red errors

---

## Paper trade a signal

1. Wait for a verified LONG / SHORT card  
2. Use **Lock** / paper-trade control on that signal  
3. Watch live P&L update with the price stream  

---

## Optional later

| Goal | Action |
|------|--------|
| Public URL | Host the HTML on GitHub Pages (static) |
| Scan while PC is off | Deploy optional `worker.js` on a small VPS |
| Custom news source | Add another `addNewsSource(...)` entry in the script |

Full details: see **README.md** and **NEWS-SOURCES.md**.
