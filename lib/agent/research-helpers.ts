/**
 * Shared research helpers — Finnhub API client + technical indicators.
 *
 * Used by both the main agent tools (lib/agent/tools.ts) and the
 * run-followup chat (api/chat/run-followup/route.ts) to avoid duplication.
 */

import { mayCall, noteAllowance, type QuoteCaller } from "@/lib/market-data/quote-budget";

const FINNHUB_KEY = process.env.FINNHUB_API_KEY!;
const API_TIMEOUT_MS = 10_000;

// ── 5-minute in-memory cache ────────────────────────────────────────────────

const finnhubCache = new Map<string, { data: unknown; ts: number }>();
const CACHE_TTL = 5 * 60 * 1000;

// Live quotes get their own (much shorter) TTL and skip the Next.js Data
// Cache entirely — see `isLiveQuote` below. Since 2026-09-29 `/quote` is only
// the fallback behind Alpaca (lib/market-data/live-quote); when it is in use,
// 30s absorbs the burst of a whole book falling back at once without
// tripping Finnhub's 60/min limit.
const QUOTE_CACHE_TTL = 30 * 1000;

/**
 * A price that must reflect the market RIGHT NOW, not "recently".
 *
 * Quotes must never enter the Next.js Data Cache. That cache is
 * stale-while-revalidate and persists across invocations and deploys on
 * Vercel, so the first read after any idle gap is served an arbitrarily old
 * value — the previous session's close after an overnight gap. For the
 * trigger evaluator that means the first evaluation after a quiet period can
 * score the move from our entry and the trail against yesterday's price, which
 * is precisely when a gap move makes a protective stop matter most.
 * Slow-moving endpoints (profile, metrics, financials) keep the normal cache.
 */
function isLiveQuote(path: string): boolean {
  return path.startsWith("/quote");
}

// ── Soft concurrency limit (60/min Finnhub rate limit) ──────────────────────

let finnhubInFlight = 0;
const FINNHUB_MAX_CONCURRENT = 5;

async function finnhubThrottle(): Promise<void> {
  while (finnhubInFlight >= FINNHUB_MAX_CONCURRENT) {
    await new Promise(r => setTimeout(r, 100));
  }
  finnhubInFlight++;
}

function finnhubRelease(): void {
  finnhubInFlight--;
}

// ── API call stats (optional — pass defaultStats if you don't need tracking) ─

export interface ApiCallStats {
  finnhub: number;
  fmp: number;
  errors: number;
}

export const defaultStats: ApiCallStats = { finnhub: 0, fmp: 0, errors: 0 };

// ── Finnhub fetch with cache, throttle, retries ─────────────────────────────

export function finnhub(
  path: string,
  retries = 2,
  stats: ApiCallStats = defaultStats,
  /** Who is asking for a `/quote`. Everyone but the trigger check yields when the minute runs low. */
  caller: QuoteCaller = "other",
): Promise<{ data: unknown; error?: string }> {
  // Two readers asking for the same path at once (a stock's profile, its filed statements) share one request.
  if (isLiveQuote(path)) return finnhubOnce(path, retries, stats, caller);
  const pending = finnhubInFlight.get(path);
  if (pending) return pending;
  const read = finnhubOnce(path, retries, stats, caller).finally(() => finnhubInFlight.delete(path));
  finnhubInFlight.set(path, read);
  return read;
}

/** The Finnhub reads under way, by path. */
const finnhubInFlight = new Map<string, Promise<{ data: unknown; error?: string }>>();

async function finnhubOnce(path: string, retries: number, stats: ApiCallStats, caller: QuoteCaller): Promise<{ data: unknown; error?: string }> {
  // Check cache first. Live quotes use the short TTL; everything else keeps
  // the 5-minute one.
  const liveQuote = isLiveQuote(path);
  const ttl = liveQuote ? QUOTE_CACHE_TTL : CACHE_TTL;
  const cached = finnhubCache.get(path);
  if (cached && Date.now() - cached.ts < ttl) {
    return { data: cached.data };
  }

  const url = `https://finnhub.io/api/v1${path}${path.includes("?") ? "&" : "?"}token=${FINNHUB_KEY}`;
  const endpoint = path.split("?")[0];
  stats.finnhub++;

  await finnhubThrottle();
  try {
    // Asked here, after the wait for a slot, so a burst is judged against
    // what the replies ahead of it reported (lib/market-data/quote-budget).
    if (liveQuote && !mayCall("finnhub", caller)) {
      return { data: null, error: `Finnhub ${endpoint} held for the trigger check (rate limit reserve)` };
    }
    let t0 = Date.now();
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        t0 = Date.now();
        const res = await fetch(url, {
          // Quotes, company news and the earnings calendar bypass the Data
          // Cache outright (it outlives a run: a retry could be handed the
          // morning's copy, and a close pass a calendar from before the
          // reports posted); slower endpoints keep it.
          ...(liveQuote || endpoint === "/company-news" || endpoint === "/calendar/earnings"
            ? { cache: "no-store" as const }
            : { next: { revalidate: 300 } }),
          signal: AbortSignal.timeout(API_TIMEOUT_MS),
        });
        const elapsed = Date.now() - t0;
        // What the key has left this minute — the quote fallback yields to
        // the trigger check on it (lib/market-data/quote-budget).
        noteAllowance("finnhub", res.headers);
        if (res.status === 429) {
          if (attempt < retries) {
            console.warn(`[finnhub] 429 on ${endpoint}, retry ${attempt + 1}/${retries} after 1s`);
            await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
            continue;
          }
          stats.errors++;
          const msg = `Finnhub ${endpoint} rate limited (429) after ${retries} retries`;
          console.warn(`[finnhub] ${msg}`);
          return { data: null, error: msg };
        }
        if (!res.ok) {
          stats.errors++;
          const msg = `Finnhub ${endpoint} returned ${res.status} (${elapsed}ms)`;
          console.warn(`[finnhub] ${msg}`);
          return { data: null, error: msg };
        }
        if (elapsed > 3000) {
          console.warn(`[finnhub] SLOW ${endpoint} took ${elapsed}ms`);
        }
        const json = await res.json();
        finnhubCache.set(path, { data: json, ts: Date.now() });
        return { data: json };
      } catch (err) {
        if (attempt < retries) {
          console.warn(`[finnhub] ${endpoint} fetch error, retry ${attempt + 1}/${retries}`);
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
        stats.errors++;
        const elapsed = Date.now() - t0;
        const isTimeout = err instanceof Error && err.name === "TimeoutError";
        const msg = isTimeout
          ? `Finnhub ${endpoint} TIMEOUT after ${elapsed}ms`
          : `Finnhub ${endpoint} fetch failed (${elapsed}ms): ${err instanceof Error ? err.message : "unknown"}`;
        console.error(`[finnhub] ${msg}`);
        return { data: null, error: msg };
      }
    }
    return { data: null, error: `Finnhub ${endpoint} exhausted retries` };
  } finally {
    finnhubRelease();
  }
}

// Quote freshness lives in lib/market-data/quote-age.ts (one place for buys, chat and research).

