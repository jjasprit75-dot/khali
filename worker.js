#!/usr/bin/env node
/**
 * Trade Signals Pro — background worker (VPS)
 * -------------------------------------------
 * Runs continuously: prices, candles, MTF, patterns, news, autonomous decisions.
 * Persists state to ./data/state.json and serves it to the dashboard.
 *
 * Dashboard catch-up:
 *   Open:  index.html?server=https://your-vps:8787
 *   Or set localStorage key ts_server once.
 *
 * API:
 *   GET  /api/health
 *   GET  /api/boot          full snapshot for catch-up
 *   GET  /api/news?since=ms
 *   GET  /api/signals?since=ms
 *   GET  /api/decisions
 *   POST /api/ping
 */

"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");
const RETAIN_MS = 48 * 3600e3; // keep 48h of news/signals for catch-up

const SYMS = ["BTCUSDT", "ETHUSDT", "XAUTUSDT", "PAXGUSDT"];
const META = {
  BTCUSDT: { n: "BTC", page: "crypto" },
  ETHUSDT: { n: "ETH", page: "crypto" },
  XAUTUSDT: { n: "XAUT", page: "gold" },
  PAXGUSDT: { n: "PAXG", page: "gold" }
};
const TFSEC = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };
const BYBIT_IV = { "5m": "5", "15m": "15", "1h": "60", "4h": "240", "1d": "D" };

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const state = {
  startedAt: Date.now(),
  prices: {},
  mtf: {},
  atr: {},
  atr15: {},
  entry5: {},
  pats: [],
  news: [],
  decisions: [],
  ticks: 0,
  lastCycleAt: 0,
  lastNewsAt: 0,
  errors: []
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadState() {
  try {
    if (!fs.existsSync(STATE_FILE)) return;
    const j = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    if (j.prices) state.prices = j.prices;
    if (j.mtf) state.mtf = j.mtf;
    if (j.atr) state.atr = j.atr;
    if (j.atr15) state.atr15 = j.atr15;
    if (j.entry5) state.entry5 = j.entry5;
    if (Array.isArray(j.pats)) state.pats = j.pats;
    if (Array.isArray(j.news)) state.news = j.news;
    if (Array.isArray(j.decisions)) state.decisions = j.decisions;
    prune();
    console.log("[boot] restored state · news", state.news.length, "· pats", state.pats.length);
  } catch (e) {
    console.warn("[boot] restore failed", e.message);
  }
}

function saveState() {
  try {
    ensureDataDir();
    const tmp = STATE_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify({
      at: Date.now(),
      prices: state.prices,
      mtf: state.mtf,
      atr: state.atr,
      atr15: state.atr15,
      entry5: state.entry5,
      pats: state.pats.slice(0, 200),
      news: state.news.slice(0, 400),
      decisions: state.decisions.slice(0, 100)
    }));
    fs.renameSync(tmp, STATE_FILE);
  } catch (e) {
    console.warn("[save]", e.message);
  }
}

function prune() {
  const now = Date.now();
  state.pats = (state.pats || []).filter(p => p && p.ts && now - p.ts < RETAIN_MS);
  state.news = (state.news || []).filter(n => n && n.ts && now - n.ts < RETAIN_MS);
  state.decisions = (state.decisions || []).filter(d => d && d.ts && now - d.ts < RETAIN_MS);
}

function logErr(tag, e) {
  const msg = String((e && e.message) || e).slice(0, 160);
  state.errors.unshift({ at: Date.now(), tag, msg });
  if (state.errors.length > 40) state.errors.length = 40;
  console.warn("[" + tag + "]", msg);
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------
function fetchJson(url, ms = 8000) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.get(url, { timeout: ms, headers: { "User-Agent": "TradeSignalsWorker/1.0" } }, res => {
      if (res.statusCode >= 400) {
        res.resume();
        return reject(new Error("HTTP " + res.statusCode + " " + url));
      }
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("timeout " + url)); });
  });
}

function fetchText(url, ms = 10000) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.get(url, { timeout: ms, headers: { "User-Agent": "TradeSignalsWorker/1.0" } }, res => {
      if (res.statusCode >= 400) {
        res.resume();
        return reject(new Error("HTTP " + res.statusCode));
      }
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("timeout")); });
  });
}

// ---------------------------------------------------------------------------
// Market data
// ---------------------------------------------------------------------------
async function refreshPrices() {
  await Promise.all(SYMS.map(async sym => {
    try {
      const j = await fetchJson(`https://api.binance.com/api/v3/ticker/24hr?symbol=${sym}`, 6000);
      if (+j.lastPrice > 0) {
        state.prices[sym] = {
          px: +j.lastPrice,
          chg: +j.priceChangePercent,
          high: +j.highPrice,
          low: +j.lowPrice,
          vol: +j.quoteVolume,
          ts: Date.now(),
          src: "Binance"
        };
        return;
      }
    } catch (e) {
      logErr("px-binance-" + sym, e);
    }
    try {
      const j = await fetchJson(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${sym}`, 6000);
      const row = j && j.result && j.result.list && j.result.list[0];
      if (row && +row.lastPrice > 0) {
        state.prices[sym] = {
          px: +row.lastPrice,
          chg: +row.price24hPcnt * 100,
          high: +row.highPrice24h,
          low: +row.lowPrice24h,
          vol: +row.turnover24h,
          ts: Date.now(),
          src: "Bybit"
        };
      }
    } catch (e) {
      logErr("px-bybit-" + sym, e);
    }
  }));
}

async function loadCandles(sym, tf, limit = 200) {
  try {
    const j = await fetchJson(
      `https://api.binance.com/api/v3/klines?symbol=${sym}&interval=${tf}&limit=${limit}`,
      8000
    );
    if (Array.isArray(j) && j.length) {
      return j.map(k => ({
        time: Math.floor(k[0] / 1000),
        open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5]
      }));
    }
  } catch (e) {
    logErr("kline-binance", e);
  }
  try {
    const j = await fetchJson(
      `https://api.bybit.com/v5/market/kline?category=spot&symbol=${sym}&interval=${BYBIT_IV[tf]}&limit=${Math.min(limit, 1000)}`,
      8000
    );
    const list = j && j.result && j.result.list;
    if (Array.isArray(list) && list.length) {
      return list.map(k => ({
        time: Math.floor(+k[0] / 1000),
        open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5]
      })).reverse();
    }
  } catch (e) {
    logErr("kline-bybit", e);
  }
  return [];
}

function emaArr(vals, n) {
  const out = new Array(vals.length).fill(NaN);
  if (vals.length < n) return out;
  const k = 2 / (n + 1);
  let s = 0;
  for (let i = 0; i < n; i++) s += vals[i];
  let e = s / n;
  out[n - 1] = e;
  for (let i = n; i < vals.length; i++) {
    e = vals[i] * k + e * (1 - k);
    out[i] = e;
  }
  return out;
}

function atrArr(cs, n = 14) {
  const out = new Array(cs.length).fill(NaN);
  if (cs.length <= n) return out;
  const tr = cs.map((c, i) =>
    i === 0 ? c.high - c.low
      : Math.max(c.high - c.low, Math.abs(c.high - cs[i - 1].close), Math.abs(c.low - cs[i - 1].close))
  );
  let a = 0;
  for (let i = 1; i <= n; i++) a += tr[i];
  a /= n;
  out[n] = a;
  for (let i = n + 1; i < cs.length; i++) {
    a = (a * (n - 1) + tr[i]) / n;
    out[i] = a;
  }
  return out;
}

function rsiArr(cs, n = 14) {
  const out = new Array(cs.length).fill(NaN);
  if (cs.length <= n) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) {
    const d = cs[i].close - cs[i - 1].close;
    if (d >= 0) g += d; else l -= d;
  }
  g /= n; l /= n;
  out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < cs.length; i++) {
    const d = cs[i].close - cs[i - 1].close;
    g = (g * (n - 1) + (d > 0 ? d : 0)) / n;
    l = (l * (n - 1) + (d < 0 ? -d : 0)) / n;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

function trendDir(cs) {
  if (!cs || cs.length < 55) return 0;
  const closes = cs.map(c => c.close);
  const e20 = emaArr(closes, 20);
  const e50 = emaArr(closes, 50);
  const i = cs.length - 1;
  if (!isFinite(e20[i]) || !isFinite(e50[i])) return 0;
  const c = cs[i].close;
  if (c > e50[i] && e20[i] > e50[i]) return 1;
  if (c < e50[i] && e20[i] < e50[i]) return -1;
  return 0;
}

function structureLabel(cs, lookback = 10) {
  if (!cs || cs.length < lookback * 2) return { label: "unknown", dir: 0 };
  const rec = cs.slice(-lookback);
  const pri = cs.slice(-lookback * 2, -lookback);
  const hi = a => Math.max(...a.map(c => c.high));
  const lo = a => Math.min(...a.map(c => c.low));
  const hh = hi(rec) > hi(pri), hl = lo(rec) > lo(pri);
  const lh = hi(rec) < hi(pri), ll = lo(rec) < lo(pri);
  if (hh && hl) return { label: "HH/HL", dir: 1 };
  if (lh && ll) return { label: "LH/LL", dir: -1 };
  return { label: "mixed", dir: 0 };
}

function simplePatterns(cs) {
  if (!cs || cs.length < 3) return [];
  const i = cs.length - 1;
  const c = cs[i], p = cs[i - 1];
  const rng = c.high - c.low;
  if (!(rng > 0)) return [];
  const body = Math.abs(c.close - c.open);
  const top = Math.max(c.open, c.close), bot = Math.min(c.open, c.close);
  const up = c.high - top, dn = bot - c.low;
  const out = [];
  const pBody = Math.abs(p.close - p.open);
  if (c.close > c.open && p.close < p.open && c.close >= p.open && c.open <= p.close && body > pBody * 1.05)
    out.push({ side: "L", name: "Bullish Engulfing" });
  if (c.close < c.open && p.close > p.open && c.close <= p.open && c.open >= p.close && body > pBody * 1.05)
    out.push({ side: "S", name: "Bearish Engulfing" });
  if (dn >= body * 2 && up <= body * 0.6 && dn >= rng * 0.55)
    out.push({ side: "L", name: "Hammer / Bull Pin" });
  if (up >= body * 2 && dn <= body * 0.6 && up >= rng * 0.55)
    out.push({ side: "S", name: "Shooting Star / Bear Pin" });
  return out;
}

function getTradeLevels(sym, entry, side) {
  const atr = state.atr[sym] || state.atr15[sym] || entry * 0.01;
  const d = side === "L" ? 1 : -1;
  const slDist = atr * 1.5;
  const tpDist = atr * 2.25;
  return {
    sl: entry - d * slDist,
    tp1: entry + d * tpDist,
    tp2: entry + d * atr * 3,
    mode: "ATR"
  };
}

async function refreshMTFAndAnalyze() {
  const decisions = [];
  for (const sym of SYMS) {
    try {
      const [c15raw, c1hraw, c4hraw, c5raw] = await Promise.all([
        loadCandles(sym, "15m", 120),
        loadCandles(sym, "1h", 120),
        loadCandles(sym, "4h", 100),
        loadCandles(sym, "5m", 40)
      ]);
      const c15 = c15raw.slice(0, -1);
      const c1h = c1hraw.slice(0, -1);
      const c4h = c4hraw.slice(0, -1);
      const c5 = c5raw.slice(0, -1);

      const st = state.mtf[sym] || (state.mtf[sym] = {});
      st["15m"] = trendDir(c15);
      st["1h"] = trendDir(c1h);
      st["4h"] = trendDir(c4h);
      st["15mAt"] = st["1hAt"] = st["4hAt"] = Date.now();

      if (c1h.length >= 30) {
        const atr = atrArr(c1h, 14);
        const last = atr[atr.length - 1];
        if (last > 0) state.atr[sym] = last;
      }
      if (c15.length >= 30) {
        const atr = atrArr(c15, 14);
        const last = atr[atr.length - 1];
        if (last > 0) state.atr15[sym] = last;
      }

      if (c5.length >= 2) {
        const last = c5[c5.length - 1];
        const prev = c5[c5.length - 2];
        const dir = last.close > prev.close ? 1 : last.close < prev.close ? -1 : 0;
        state.entry5[sym] = {
          dir,
          candleCloseAt: (last.time + TFSEC["5m"]) * 1000,
          px: last.close,
          ts: Date.now()
        };
      }

      // Autonomous decision (simplified port of dashboard engine)
      const t1h = st["1h"] || 0;
      const t4h = st["4h"] || 0;
      let trendDirN = 0;
      if (t1h === 1 && t4h === 1) trendDirN = 1;
      else if (t1h === -1 && t4h === -1) trendDirN = -1;

      const price = state.prices[sym];
      const priceFresh = price && Date.now() - price.ts < 60000;
      const struct = structureLabel(c15);
      const patterns = simplePatterns(c15);
      const alignedPat = patterns.find(p => (p.side === "L" ? 1 : -1) === trendDirN);
      const entry5 = state.entry5[sym];
      const entry5Ok = entry5 && entry5.dir === trendDirN &&
        Date.now() - entry5.candleCloseAt <= 2 * TFSEC["5m"] * 1000;

      const reasons = [];
      const rejectReasons = [];
      let side = "WAIT";

      if (!priceFresh) rejectReasons.push("price stale");
      if (!trendDirN) rejectReasons.push("4H+1H not aligned");
      else reasons.push(trendDirN > 0 ? "4H+1H bullish" : "4H+1H bearish");
      if (alignedPat) reasons.push("15m " + alignedPat.name);
      else if (trendDirN) rejectReasons.push("no aligned 15m pattern");
      if (entry5Ok) reasons.push("5m confirm");
      if (struct.dir === trendDirN) reasons.push("structure " + struct.label);

      if (trendDirN === 1 && alignedPat && priceFresh) side = "BUY";
      else if (trendDirN === -1 && alignedPat && priceFresh) side = "SELL";

      let confidence = 0, entry = null, sl = null, tp1 = null, tp2 = null, rr = null;
      if (side !== "WAIT" && price) {
        confidence = 60;
        if (t1h === trendDirN && t4h === trendDirN) confidence += 10;
        if (alignedPat) confidence += 8;
        if (entry5Ok) confidence += 6;
        if (struct.dir === trendDirN) confidence += 4;
        confidence = Math.max(50, Math.min(95, confidence));
        entry = price.px;
        const lv = getTradeLevels(sym, entry, side === "BUY" ? "L" : "S");
        sl = lv.sl; tp1 = lv.tp1; tp2 = lv.tp2;
        rr = Math.abs(tp1 - entry) / Math.abs(entry - sl);
        if (rr < 1.2) {
          side = "WAIT";
          rejectReasons.push("R:R < 1.2");
        }
      }

      const decision = {
        symbol: sym,
        n: META[sym].n,
        side,
        entry, sl, tp1, tp2,
        confidence: side === "WAIT" ? 0 : confidence,
        reasons,
        rejectReasons: side === "WAIT" ? rejectReasons : [],
        structure: {
          label: struct.label,
          trend4h: t4h,
          trend1h: t1h,
          pattern15m: alignedPat ? alignedPat.name : null,
          confirm5m: !!entry5Ok
        },
        rr,
        ts: Date.now(),
        source: "vps-worker"
      };
      decisions.push(decision);

      // Promote tradeable decisions into pats (dashboard-compatible)
      if (side === "BUY" || side === "SELL") {
        const tradeSide = side === "BUY" ? "L" : "S";
        const patKey = (alignedPat ? alignedPat.name : struct.label || "struct").replace(/\s+/g, "_").slice(0, 24);
        const id = "a|" + sym + "|" + side + "|" + patKey;
        const sig = {
          id,
          title: (alignedPat ? alignedPat.name : "Structure setup") + " · worker · " + META[sym].n,
          symbol: META[sym].n,
          n: META[sym].n,
          sym,
          side: tradeSide,
          score: confidence,
          tags: ["Autonomous", "Candle", "Confirmed", "Worker"],
          ts: Date.now(),
          link: "",
          cat: "pattern",
          page: META[sym].page,
          note: reasons.slice(0, 4).join(" · "),
          agent: { entry, sl, tp1, tp2, rr, structure: decision.structure }
        };
        state.pats = state.pats.filter(p => p.id !== id).concat([sig]);
      }
    } catch (e) {
      logErr("analyze-" + sym, e);
    }
  }
  state.decisions = decisions;
  state.lastCycleAt = Date.now();
}

// ---------------------------------------------------------------------------
// News (lightweight multi-source)
// ---------------------------------------------------------------------------
const BULL = /\b(surge|rally|soar|breakout|record high|approval|approve[sd]?|etf inflows?|accumulate|adoption|partnership|upgrade|bullish)\b/i;
const BEAR = /\b(crash|plunge|hack|exploit|ban|lawsuit|sec charges|outflow|liquidation|bearish|collapse|fraud)\b/i;
const RUMOR = /\brumou?r|reportedly|allegedly|sources? say|speculat|\bcould\b|\bmay\b|\bmight\b/i;

function scoreTitle(title) {
  let raw = 0;
  if (BULL.test(title)) raw += 1.5;
  if (BEAR.test(title)) raw -= 1.5;
  if (RUMOR.test(title)) raw *= 0.4;
  const side = raw > 0.4 ? "L" : raw < -0.4 ? "S" : "U";
  const score = Math.round(Math.min(90, 55 + Math.abs(raw) * 12));
  return { side, score, raw };
}

function newsId(title) {
  return "n|" + String(title || "").toLowerCase().slice(0, 70);
}

async function refreshNews() {
  const items = [];
  try {
    const j = await fetchJson("https://min-api.cryptocompare.com/data/v2/news/?lang=EN", 8000);
    (j.Data || []).slice(0, 40).forEach(a => {
      const title = a.title;
      if (!title) return;
      const sc = scoreTitle(title);
      items.push({
        id: newsId(title),
        title,
        link: a.url || "",
        ts: a.published_on ? a.published_on * 1000 : Date.now(),
        sourceName: (a.source_info && a.source_info.name) || a.source || "CryptoCompare",
        cat: "crypto",
        ...sc,
        tags: ["News"]
      });
    });
  } catch (e) {
    logErr("news-cc", e);
  }

  try {
    const j = await fetchJson("https://cryptocurrency.cv/api/news?limit=30", 8000);
    const arr = j.articles || j.data || (Array.isArray(j) ? j : []);
    arr.forEach(a => {
      const title = a.title || a.headline;
      if (!title) return;
      const sc = scoreTitle(title);
      const ts = Date.parse(a.pubDate || a.published_at || a.publishedAt || "") || 0;
      if (!ts) return;
      items.push({
        id: newsId(title),
        title,
        link: a.link || a.url || "",
        ts,
        sourceName: a.source || "cryptocurrency.cv",
        cat: "crypto",
        ...sc,
        tags: ["News"]
      });
    });
  } catch (e) {
    logErr("news-cv", e);
  }

  const map = new Map(state.news.map(n => [n.id, n]));
  items.forEach(i => {
    if (!i.id || !i.ts) return;
    const prev = map.get(i.id);
    if (!prev || (i.ts > (prev.ts || 0))) map.set(i.id, i);
  });
  state.news = Array.from(map.values())
    .filter(n => Date.now() - n.ts < RETAIN_MS)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 400);
  state.lastNewsAt = Date.now();
}

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------
let busyCycle = false;
async function cycle() {
  if (busyCycle) return;
  busyCycle = true;
  try {
    await refreshPrices();
    await refreshMTFAndAnalyze();
    prune();
    saveState();
    state.ticks++;
    console.log(
      "[cycle]",
      new Date().toISOString(),
      "px", Object.keys(state.prices).length,
      "pats", state.pats.length,
      "news", state.news.length,
      "dec", (state.decisions || []).filter(d => d.side !== "WAIT").length
    );
  } catch (e) {
    logErr("cycle", e);
  } finally {
    busyCycle = false;
  }
}

let busyNews = false;
async function newsCycle() {
  if (busyNews) return;
  busyNews = true;
  try {
    await refreshNews();
    saveState();
  } catch (e) {
    logErr("news-cycle", e);
  } finally {
    busyNews = false;
  }
}

// ---------------------------------------------------------------------------
// HTTP API for dashboard catch-up
// ---------------------------------------------------------------------------
function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res, code, obj) {
  cors(res);
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function bootPayload() {
  return {
    at: Date.now(),
    startedAt: state.startedAt,
    lastCycleAt: state.lastCycleAt,
    lastNewsAt: state.lastNewsAt,
    prices: state.prices,
    mtf: state.mtf,
    atr: state.atr,
    atr15: state.atr15,
    entry5: state.entry5,
    pats: state.pats,
    news: state.news,
    decisions: state.decisions,
    bt: {},
    worker: {
      version: "1.0.0",
      uptimeSec: Math.round((Date.now() - state.startedAt) / 1000),
      ticks: state.ticks,
      errors: state.errors.slice(0, 10)
    }
  };
}

const server = http.createServer((req, res) => {
  cors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  let u;
  try {
    u = new URL(req.url, "http://localhost");
  } catch {
    return sendJson(res, 400, { error: "bad url" });
  }
  const p = u.pathname;

  if (p === "/api/health" || p === "/health") {
    return sendJson(res, 200, {
      ok: true,
      uptimeSec: Math.round((Date.now() - state.startedAt) / 1000),
      lastCycleAt: state.lastCycleAt,
      lastNewsAt: state.lastNewsAt,
      prices: Object.keys(state.prices).length,
      pats: state.pats.length,
      news: state.news.length
    });
  }

  if (p === "/api/boot") {
    return sendJson(res, 200, bootPayload());
  }

  if (p === "/api/news") {
    const since = Number(u.searchParams.get("since") || 0);
    const list = state.news.filter(n => !since || n.ts > since);
    return sendJson(res, 200, { news: list, at: Date.now() });
  }

  if (p === "/api/signals") {
    const since = Number(u.searchParams.get("since") || 0);
    const list = state.pats.filter(n => !since || n.ts > since);
    return sendJson(res, 200, { pats: list, decisions: state.decisions, at: Date.now() });
  }

  if (p === "/api/decisions") {
    return sendJson(res, 200, { decisions: state.decisions, at: Date.now() });
  }

  if (p === "/api/ping" && req.method === "POST") {
    return sendJson(res, 200, { pong: Date.now() });
  }

  if (p === "/" || p === "/api") {
    return sendJson(res, 200, {
      service: "Trade Signals Pro Worker",
      endpoints: ["/api/health", "/api/boot", "/api/news", "/api/signals", "/api/decisions"],
      tip: "Open dashboard with ?server=http://THIS_HOST:" + PORT
    });
  }

  sendJson(res, 404, { error: "not found" });
});

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
ensureDataDir();
loadState();

server.listen(PORT, HOST, () => {
  console.log(`[listen] http://${HOST}:${PORT}`);
  console.log(`[tip] dashboard: your.html?server=http://YOUR_VPS_IP:${PORT}`);
});

// Immediate warm-up, then intervals
(async () => {
  await cycle();
  await newsCycle();
})();

setInterval(cycle, 90 * 1000);       // market analysis ~ every 1.5 min
setInterval(newsCycle, 3 * 60 * 1000); // news every 3 min
setInterval(saveState, 60 * 1000);

process.on("SIGINT", () => { saveState(); process.exit(0); });
process.on("SIGTERM", () => { saveState(); process.exit(0); });
