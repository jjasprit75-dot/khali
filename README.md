# Trade Signals Pro — VPS Background Worker

A browser tab **cannot** keep scanning after you close it. This small Node.js worker runs 24/7 on a cloud VPS, stores news + signals, and lets the dashboard **catch up** when you open it again (even after a full day offline).

## What it does

- Polls live prices (Binance / Bybit)
- Builds multi-timeframe trends + simple pattern decisions
- Ingests crypto news
- Saves state to `./data/state.json` (48h retention)
- Serves HTTP API for the dashboard

## Quick start (any Linux VPS)

```bash
# 1) Upload this folder to the VPS, then:
cd vps-worker
node worker.js
```

Worker listens on **port 8787** by default.

### Run forever with PM2 (recommended)

```bash
npm install -g pm2
cd vps-worker
pm2 start worker.js --name trade-signals --time
pm2 save
pm2 startup    # follow the printed command so it survives reboot
```

### Or systemd

```ini
# /etc/systemd/system/trade-signals.service
[Unit]
Description=Trade Signals Worker
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/trade-signals/vps-worker
ExecStart=/usr/bin/node worker.js
Restart=always
Environment=PORT=8787
Environment=HOST=0.0.0.0

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now trade-signals
```

## Open the firewall

```bash
# Ubuntu example
sudo ufw allow 8787/tcp
```

Prefer putting Nginx/Caddy in front with HTTPS and proxying to `127.0.0.1:8787`.

## Connect the dashboard

**Option A — URL once**

```
Trade_Signals_Pro_Final.html?server=http://YOUR_VPS_IP:8787
```

**Option B — Feed Health tab**

1. Open dashboard → **Health**
2. Paste `http://YOUR_VPS_IP:8787`
3. **Save** → **Test & Catch up**

The URL is stored in `localStorage` (`ts_server`).

## API

| Endpoint | Purpose |
|----------|---------|
| `GET /api/health` | Liveness + counts |
| `GET /api/boot` | Full snapshot (dashboard catch-up) |
| `GET /api/news?since=ms` | News since timestamp |
| `GET /api/signals?since=ms` | Pattern / auto signals |
| `GET /api/decisions` | Last autonomous decisions |

## Intervals

- Market cycle: ~90 seconds  
- News cycle: ~3 minutes  
- Disk save: every 60 seconds + on shutdown  

## Notes

- No API keys required for the default public endpoints.
- This is educational / paper-trading support, not financial advice.
- For production, put TLS in front and restrict access (VPN, basic auth, or firewall allowlist).
