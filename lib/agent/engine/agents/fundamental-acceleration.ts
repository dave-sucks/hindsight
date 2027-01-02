/**
 * Fundamental acceleration: a discovery agent. Each trading evening, after
 * the screen table is built, it reads the companies in one analyst's
 * universe whose latest report, however long ago, beat the EPS estimate and
 * shows the business speeding up (revenue growth up on the quarter before,
 * operating margin up on a year before), whatever the price did, reads the
 * release of the best of them and sends the few worth a full look to the
 * Writer with a brief. It never buys.
 *
 * Built as Earnings winners is (./earnings-winners.ts): its instructions are
 * its own text; its tools the screen, one stock's data, its SEC filings, the
 * web and the Writer's dispatch. Its up-front calls: the analyst, then its
 * screen, whose filters are this call's and nowhere in its text. It reads no
 * playbook up front: no playbook is written for a strong report the market
 * met quietly, so the Writer picks one from where the price sits. Its message
 * is its schedule line's kickoff (lib/agent/engine/schedule.ts). The one
 * discovery run (lib/agent/discovery/run.ts) runs it for the analysts the
 * owner has it feed, with his switch and limit.
 */
import { MODES } from "@/lib/agent/modes";
import type { RunnableRecord } from "../types";

export const FUNDAMENTAL_ACCELERATION: RunnableRecord = {
  id: "discovery_fundamental_acceleration",
  name: "Fundamental acceleration",
  does: "Each trading evening, reads the companies in an analyst's universe whose latest report, however long ago, beat the EPS estimate, with revenue growth up on the quarter before and operating margin up on a year before, whatever the price did; reads the release of the best to check the speed-up is the business, and sends the few worth a full look to the Writer with a brief. It never buys.",
  messageFrom: "The schedule (lib/agent/engine/schedule.ts): its kickoff.",
  subject: "analyst",
  // The morning runs' model.
  model: MODES["research-run"].model,
  maxSteps: 30,
  // 30 seconds inside the 800 the function it runs in may take (app/api/inngest/route.ts).
  timeoutMs: 770_000,
  instructions: ["discovery-fundamental-acceleration.md"],
  // The analyst it works for, then its screen, the owner's agreed requirements: the latest report, on any day until the next one, with an EPS beat and both changes above zero (each column rounds to 0.1; a stock with no EPS surprise fails), $200M or more, the biggest rise in growth first.
  calls: [
    { tool: "get_analysts", input: { analyst: { fromRun: "analystId" } } },
    {
      tool: "get_stocks",
      input: {
        analyst_universe: true,
        ours: "leave_out",
        filters: [
          { column: "eps_surprise", min: 0.1 },
          { column: "growth_change", min: 0.1 },
          { column: "operating_margin_change", min: 0.1 },
          { column: "market_cap", min: 200_000_000 },
        ],
        sort_by: "growth_change",
      },
    },
  ],
  tools: ["get_stocks", "get_sec_filings", "web_search", "dispatch_thesis_research"],
  output: "Its write-up: how many stocks its screen listed, each stock it sent and what sped up, and why it passed the rest near the top.",
};
