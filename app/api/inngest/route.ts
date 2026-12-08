import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import { reconcileOrders } from "@/lib/inngest/functions/reconcile-orders";
import { syncHeartbeat } from "@/lib/inngest/functions/sync-heartbeat";
import { evaluateTrade } from "@/lib/inngest/functions/trade-evaluator";
import { morningResearch } from "@/lib/inngest/functions/morning-research";
import { eodEvaluation } from "@/lib/inngest/functions/eod-evaluation";
import { vendorProbe } from "@/lib/inngest/functions/vendor-probe";
import { indicatorSnapshot } from "@/lib/inngest/functions/indicator-snapshot";
import { marketPrices } from "@/lib/inngest/functions/market-prices";
import { dailyRunDigest } from "@/lib/inngest/functions/daily-run-digest";
import { accuracyScorer } from "@/lib/inngest/functions/accuracy-scorer";
import { triggerEvaluator } from "@/lib/inngest/functions/trigger-evaluator";
import { tacticalRun } from "@/lib/inngest/functions/tactical-run";
import { afterBuyRun } from "@/lib/inngest/functions/after-buy-run";
import { episodeTts } from "@/lib/inngest/functions/episode-tts";
import { podcastSegmentRun } from "@/lib/inngest/functions/podcast-segment-run";
// THESIS_RESEARCH_V2 Phase 1 — sub-agent dispatched by Principal Chat
// (and later Discovery / Daily / Tactical) to write one deep thesis.
import { thesisWriter } from "@/lib/inngest/functions/thesis-writer";
// Trade-as-Proposal — every 30 min during ET market hours, sweep
// Order(AWAITING_APPROVAL) rows past their expiresAt and flip them to
// EXPIRED. Cancels the paired PENDING_APPROVAL Position for OPEN intent
// and writes a PROPOSAL_EXPIRED ThesisUpdate so the agent reads it next
// run. See docs/plans/TRADE_AS_PROPOSAL.md.
import { proposalExpiry } from "@/lib/inngest/functions/proposal-expiry";
import { endStaleRunsJob } from "@/lib/inngest/functions/end-stale-runs";
// Daily Portfolio Digest (EOD, 8 PM ET Mon-Fri) — one account-level digest per
// trading day across all run types + analysts. ADDITIVE: nothing consumes the
// rows yet (agent rewire is a separate reviewed PR). See
// docs/plans/PORTFOLIO_DIGEST.md (Feature A).
import { portfolioDigest } from "@/lib/inngest/functions/portfolio-digest";
import { marketReviewer } from "@/lib/inngest/functions/market-reviewer";
// The one scheduler: every agent in lib/agent/engine/schedule.ts at its time.
import { agentScheduler } from "@/lib/inngest/functions/agent-scheduler";
// The approval email; an Auto trade's waits for the analyst's write-up.
import { proposalPendingEmail } from "@/lib/inngest/functions/proposal-pending-email";
// Quarterly: classify in GICS every stock still empty (expert review 1.14-8).
import { gicsSweep, gicsClassifyOne } from "@/lib/inngest/functions/gics-sweep";

// Vercel function timeout for ALL Inngest functions served from this route.
// Set to the Vercel Pro plan's 800s ceiling because the heaviest paths
// (research-run at maxDuration:800, thesis-writer at maxDuration:800 post
// 2026-05-20) need every second of it. The shorter-mode functions (tactical
// 240s, discovery 270s, sync-heartbeat ~10s, etc.) don't pay anything for
// the higher ceiling — they return early.
//
// History:
//   • 2026-05-13: was 300 (Vercel Hobby ceiling). Discovery had to throttle
//     to maxDuration:270 to fit.
//   • 2026-05-15: research-run swap to gpt-5.5 + Vercel Pro upgrade →
//     modes.ts bumped research-run to 800 but THIS file was left at 300,
//     silently capping every Inngest path to 5 min.
//   • 2026-05-20: thesis-writer hit the 270s abort on a real refresh test
//     (synthesis + outer agent + record_thesis didn't fit). Bumped the
//     mode to 800 + this file to 800 in the same change.
export const maxDuration = 800;

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    // Existing
    reconcileOrders,
    // Hourly Alpaca↔DB drift detector. Writes one SyncHealthSnapshot row per run.
    // Restored 2026-05-11 after PR #238 deleted it — see /intelligence Health tab.
    syncHeartbeat,
    evaluateTrade,
    morningResearch,
    eodEvaluation,
    // 11 AM ET Mon-Fri — per-owner digest of every analyst's morning activity
    // (new positions, closed positions, material thesis changes). Trade-opened
    // and trade-closed alerts fire immediately per-trade; this is the daily
    // roll-up scan-at-a-glance.
    dailyRunDigest,
    accuracyScorer,
    // 6:25 AM ET Mon-Fri — market-data health: every vendor endpoint probed
    // with a mid-cap book name; emails when a source is empty or erroring
    // (DAV-239). Runs before the pipeline so the day starts with the answer.
    vendorProbe,
    // 6:30 AM ET Mon-Fri — the chart numbers every trigger reads (moving
    // averages, highs, volume average, closes, RS vs SPY, gaps) for every
    // ticker on the book, into TickerIndicators (DAV-247).
    indicatorSnapshot,
    // 5:30 PM ET Mon-Fri — the whole market's stock list and a year of daily
    // prices (StockListing, DailyPrice), for the evening screen table (review 5.9-1).
    marketPrices,
    gicsSweep,
    gicsClassifyOne,
    // The V3 Intelligence jobs (market sweep, portfolio monitor, domain
    // monitor, signal router) and their cleanup + backfill were deleted
    // 2026-09-15. The Signal / Monitor / route tables are kept as history.
    //
    // Runs every 5 min during US market hours (plus the close pass). Emits
    // `app/thesis.trigger.fired` on match.
    triggerEvaluator,
    // PR 2 — consumes `app/thesis.trigger.fired`. Spawns a focused agent
    // run scoped to one (thesis, trigger) pair. The actual
    // tactical agent runs INSIDE the function (mode='INTRADAY_TACTICAL'
    // on ResearchRun). 240s maxDuration covers the agent + bookkeeping.
    tacticalRun,
    afterBuyRun,
    // 2026-06-01: intradayEodFlatten removed — no DAY-horizon analysts in
    // production; the auto-flatten cron had no consumers. Deleted as part
    // of the Trade-as-Proposal rollout (the proposal flow would have made
    // the cron's "auto-close at 15:45" semantic incompatible with the
    // approval gate anyway). See docs/plans/TRADE_AS_PROPOSAL.md §10 Step 13.

    // 2026-04-30: morningBriefGenerator removed. The agent reads durable
    // state (theses, triggers fired since last run, today's signals)
    // directly via tools — no need for a synthesized AI digest.
    // Podcast Phase 2 — ElevenLabs TTS audio generation
    episodeTts,
    // Podcast — server-side segment run (used by "Run all")
    podcastSegmentRun,
    // THESIS_RESEARCH_V2 Phase 1 — consumes app/thesis.write.requested
    // from dispatch_thesis_research, runs the focused sub-agent that
    // produces one deep-research thesis on one ticker, emits
    // app/thesis.written on completion. concurrency:5 inside the
    // function caps parallel fan-out for the Phase-2 Discovery rollout.
    thesisWriter,
    // Trade-as-Proposal — sweep AWAITING_APPROVAL Orders past their
    // expiresAt. See lib/inngest/functions/proposal-expiry.ts.
    // Every 5 min, around the clock: a run left open past every run's time limit timed out (lib/agent/run-end.ts).
    endStaleRunsJob,
    proposalExpiry,
    // Daily Portfolio Digest — EOD account-level brief (Feature A backend).
    portfolioDigest,
    // 9:00 AM ET: the Market Reviewer researches the market and saves the market digest.
    marketReviewer,
    // Every agent on the schedule (lib/agent/engine/schedule.ts) at its time:
    // the Portfolio Manager (Thursday 10:30 AM ET, each traded book).
    agentScheduler,
    proposalPendingEmail,
  ],
});
