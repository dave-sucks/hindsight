/**
 * pre-catalyst-window.cort-replay.test.ts — a pre-event buy is told where it
 * stands against the one buying window, and so is Dave (DAV-338).
 *
 * CORT, Catalyst Event PM, FDA decision Dec 17. At 10:30 ET on 2026-09-29
 * its "within 3% of the 50-day" buy fired at $113.71 and the trigger run
 * (cmumrwuc9000004kzdx50i05j) proposed 43 shares — 79 days before the
 * event, 9 days before the pre-catalyst setup's window opens. Nothing told
 * it so: the kickoff carried the fire and the 50-day, and the proposal
 * carried the sizing and the book. The run checked only the 21-day inner
 * edge ("well outside the last 21 days").
 *
 * The window is information, not a gate (QB ruling 2026-09-29): the run is
 * told, it decides, and its trade reply carries the same line (never the
 * proposal's reason, which is the run's own words). Both halves run
 * through their real entry points here — the trigger run's own handler (the
 * model call captured, not made) and place_trade — against CORT's rows
 * (lib/agent/__fixtures__/cort-pre-catalyst-buy-2026-09-29.json).
 */
import raw from "@/lib/agent/__fixtures__/cort-pre-catalyst-buy-2026-09-29.json";
import { endedFailed } from "@/lib/replay/ended-failed";
import {
  replayTool,
  prismaDouble,
  thesisRow,
  agentConfigRow,
  accountRow,
  REPLAY_ACCOUNT_ID,
  REPLAY_ANALYST_ID,
  REPLAY_USER_ID,
} from "@/lib/replay";

/** The first turn as the model is sent it: the text, or its up-front reads and the message (lib/agent/engine/calls.ts). */
const firstTurnText = (a: { prompt?: string; messages?: Array<{ content: unknown }> }) => a.prompt ?? (a.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n\n");

const fx = raw as unknown as {
  run: { startedAt: string; parameters: { thesisId: string; triggerId: string; action: string; predicateKind: string } };
  kickoff: Array<{ type: string; text: string }>;
  thesis: Record<string, unknown> & { id: string; catalystDate: string; createdAt: string; triggers: unknown[] };
  placeTrade: Record<string, unknown>;
  proposal: { createdAt: string; rationale: string };
  analyst: Record<string, unknown> & { setupIds: string[]; triggers: unknown[] };
};

const LINE =
  "79 days to the event date (Dec 17), so the buying window opens in 9 days (Oct 8). " +
  "This playbook's buy reads 70 to 21 days before the event.";

/** What the trigger run's message says of the event (unit 5.4): the date alone; the window is its playbook's, in its instructions. */
const DATE_LINE = "79 days to the event date (Dec 17).";
/** A line as the check prices it at the fire, off the day's 50-day ($111.29): the card keeps it as handed (staged.ts). */
const FIRED_LINE = { sentence: "within 3% of the 50-day average", price: 113.71, lines: [{ low: 107.95, high: 114.63, fires: "within" as const }] };

/** What the evaluator put on the fire: the 50-day numbers behind "within 3%". */
const FIRED_CONTEXT = "50-day $111.29; price $113.71 (+2.2% from it)";

const seed = (extra: Record<string, unknown[]> = {}) => ({
  ...extra,
  thesis: [
    thesisRow({
      ...fx.thesis,
      catalystDate: new Date(fx.thesis.catalystDate),
      createdAt: new Date(fx.thesis.createdAt),
      analystId: REPLAY_ANALYST_ID,
    }),
  ],
  agentConfig: [
    agentConfigRow({
      name: "Catalyst Event PM",
      analystPrompt: "You trade dated binary events.",
      sectors: [],
      tradingEnvironment: "LIVE",
      setupIds: fx.analyst.setupIds,
      tradeSize: fx.analyst.tradeSize,
      maxPositionTotal: fx.analyst.maxPositionTotal,
      maxOpenPositions: fx.analyst.maxOpenPositions,
      // The run's sale, $103.90, is 8.6% under the $113.71 buy: inside a 10% widest stop (expert review 1.12-1,
      // 1.12-2), the most an analyst's can be. The case is the pre-event line, not the stop's width.
      autoStopPct: 10,
      triggers: fx.analyst.triggers,
    }),
  ],
  account: [
    accountRow({
      triggers: [],
      triggersSeededAt: new Date("2026-09-18T12:00:00Z"),
      requireApprovalBuysLive: true,
      requireApprovalSellsLive: true,
      requireApprovalBuysPaper: true,
      requireApprovalSellsPaper: true,
    }),
  ],
});

/** Run `fn` with only the clock set to `at`; timers and microtasks stay real. */
async function at<T>(iso: string, fn: () => Promise<T>): Promise<T> {
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  try {
    return await fn();
  } finally {
    jest.useRealTimers();
  }
}

/** The trigger run's handler for CORT's fire; returns what it sent the model first, and its instructions. */
async function triggerRunKickoff(extra: Record<string, unknown[]> = {}): Promise<{ kickoff: string; system: string }> {
  const db = prismaDouble(seed(extra) as never);
  const prompts: string[] = [];
  const systems: string[] = [];
  await jest.isolateModulesAsync(async () => {
    let handler: ((ctx: unknown) => Promise<unknown>) | undefined;
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    // The block's market numbers, stood in, so the run never asks a vendor for real.
    jest.doMock("@/lib/market-data/load-market-numbers", () => ({ loadMarketNumbers: async () => jest.requireActual("@/lib/agent/__fixtures__/market-numbers-standin").STANDIN_MARKET_NUMBERS }));
    jest.doMock("@/lib/inngest/client", () => ({
      inngest: {
        createFunction: (_c: unknown, _t: unknown, fn: typeof handler) => {
          handler = fn;
          return {};
        },
        send: jest.fn(),
      },
    }));
    // The model is the edge: capture what it is told, answer nothing.
    jest.doMock("ai", () => ({ ...jest.requireActual("ai"),
      generateText: jest.fn(async (args: { prompt?: string; messages?: Array<{ content: unknown }>; system?: string }) => {
        if (args.prompt || args.messages) prompts.push(firstTurnText(args));
        if (args.system) systems.push(args.system);
        return { steps: [], response: { messages: [] }, text: "" };
      }),
      stepCountIs: () => () => false,
    }));
    jest.doMock("@/lib/agent/model", () => ({ toolsByName: (_m: string, names: readonly string[], set: Record<string, unknown>) => Object.fromEntries(names.filter((n) => set[n] != null).map((n) => [n, set[n]])), toolsForModel: (_m: string, _a: unknown, t: unknown) => t, modelFor: () => ({}) }));
    jest.doMock("@/lib/agent/tools", () => ({ createResearchTools: () => ({ ...jest.requireActual("@/lib/agent/__fixtures__/up-front-stubs").UP_FRONT_STUBS, get_stocks: { execute: async () => ({ ok: false }) }, get_trades: { execute: async () => ({ ok: false }) } }) }));
    jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
    await import("@/lib/inngest/functions/tactical-run");
    await handler!({
      event: {
        data: {
          thesisId: fx.thesis.id,
          triggerId: fx.run.parameters.triggerId,
          analystId: REPLAY_ANALYST_ID,
          ticker: "CORT",
          action: fx.run.parameters.action,
          predicateKind: fx.run.parameters.predicateKind,
          firedPrice: 113.71,
          firedContext: FIRED_CONTEXT,
        },
      },
      step: {
        // Inngest hands a step's result across as JSON.
        run: async (_name: string, fn: () => Promise<unknown>) => {
          const out = await fn();
          return out === undefined ? undefined : JSON.parse(JSON.stringify(out));
        },
        sendEvent: jest.fn(),
      },
    }).catch(endedFailed);
  });
  // doMock outlives the isolated registry; leave nothing faked for the next test.
  for (const m of ["ai", "@/lib/agent/model", "@/lib/agent/tools", "@/lib/actions/api-keys.actions", "@/lib/inngest/client", "@/lib/prisma"]) {
    jest.dontMock(m);
  }
  if (prompts.length === 0) throw new Error("the trigger run never reached the model");
  return { kickoff: prompts[0], system: systems[0] ?? "" };
}

/** The run's call, verbatim but for its sale: its stop_loss is today's sell_if_below with its reason (the old field is read by nothing). */
const SENT = { ...fx.placeTrade, sell_if_below: fx.placeTrade.stop_loss, sell_reason: "Under the pullback's low." };

describe("CORT 2026-09-29 — a pre-event buy 79 days out", () => {
  it("the trigger run is told the days to the event, and its playbook says where the window is", async () => {
    const { kickoff, system } = await at(fx.run.startedAt, triggerRunKickoff);
    // 2026-11-18: the message from the trigger check says the trigger once, as the pill says it, with its price and id.
    // Unit 5.4 (Dec 2): it says the fire, not "Tactical run" or a declared action; the event is its date alone, and the message ends there (expert review F1-31).
    expect(kickoff).toMatch(/\n\nA trigger fired on \$CORT: "Buy if within 3% of the 50-day average" at \$[\d.]+ \(trigger [^)]+\)\. /);
    expect(kickoff.endsWith(` ${FIRED_CONTEXT} ${DATE_LINE}`)).toBe(true);
    expect(kickoff).not.toContain("buying window");
    // The window is the playbook's rule: the run reads its playbooks before it starts (ER-189), and the
    // analyst's playbook says the window on the buy's own line (review 1.8: "within 70 to 21 days before the event date").
    expect(kickoff).toContain('"toolName":"get_playbooks"');
    expect(system).not.toContain("## Your playbooks");
    const { playbooksText, playbookTemplates } = jest.requireActual("@/lib/agent/knowledge/playbooks");
    const { setupsForAnalyst } = jest.requireActual("@/lib/agent/knowledge/setups");
    expect(playbooksText({ name: "Catalyst Event PM", setups: setupsForAnalyst(fx.analyst.setupIds) }, null, (id: string) => playbookTemplates(null, id))).toContain("Buy if above the 20-day high and within 70 to 21 days before the event date");
  });

  it("the buy's reply carries the same line, the proposal's reason is the run's words alone, and it is still a proposal", async () => {
    const { refused, result, db } = await at(fx.proposal.createdAt, () =>
      replayTool("place-trade", "placeTrade", {
        seed: seed(),
        ctx: {
          runMode: "INTRADAY_TACTICAL",
          runEnvironment: "LIVE",
          accountId: REPLAY_ACCOUNT_ID,
          userId: REPLAY_USER_ID,
          tradeSize: fx.analyst.tradeSize,
          maxOpenPositions: fx.analyst.maxOpenPositions,
        },
        // The call the run made, its sale as today's field.
        args: SENT,
        quotes: { CORT: 113.71 },
        // The industry line reads Finnhub through research-helpers, which
        // the harness doesn't double; keep the test off the network.
        mocks: {
          "@/lib/agent/research-helpers": () => ({
            ...jest.requireActual("@/lib/agent/research-helpers"),
            finnhub: async () => ({ data: null, error: "replay" }),
          }),
        },
      }),
    );
    expect(refused).toBe(false);
    expect(result.data?.status).toBe("PROPOSED");
    const order = (db.store.order as Array<Record<string, unknown>>)[0];
    expect(order.status).toBe("AWAITING_APPROVAL");
    expect((result.data?.sizing as string[]).join(" ")).toContain(LINE);
    // Production's proposal carried the run's words, then the sizing; now the words alone.
    expect(order.rationale).toBe(fx.placeTrade.entry_rationale);
    expect(order.rationale as string).toContain("I am buying $CORT here because the pre-FDA setup is still intact");
    expect(fx.proposal.rationale.startsWith(order.rationale as string)).toBe(true);
    // Not a trigger's buy here (no fired trigger in the context): it waits the owner's 3 trading days, to Friday's close (card-life.ts).
    expect(order).toMatchObject({ triggerIds: [], proposedPrice: 113.71, expiresAt: new Date("2026-10-02T20:00:00Z") });
    expect(order.proposedAt).toBeInstanceOf(Date);
  });

  it("the trigger run's buy answers the trigger that woke it, keeps its fired line, and waits the owner's 3 trading days (lib/proposals/card-life.ts)", async () => {
    const { refused, db } = await at(fx.proposal.createdAt, () =>
      replayTool("place-trade", "placeTrade", {
        seed: seed(),
        ctx: {
          runMode: "INTRADAY_TACTICAL",
          runEnvironment: "LIVE",
          accountId: REPLAY_ACCOUNT_ID,
          userId: REPLAY_USER_ID,
          tradeSize: fx.analyst.tradeSize,
          maxOpenPositions: fx.analyst.maxOpenPositions,
          // What the trigger run hands its tools (tactical-run.ts): the buy that fired, on CORT.
          firedTrigger: { ticker: "CORT", side: "BUY", triggerIds: [fx.run.parameters.triggerId], line: FIRED_LINE },
        },
        args: SENT,
        quotes: { CORT: 113.71 },
        mocks: {
          "@/lib/agent/research-helpers": () => ({
            ...jest.requireActual("@/lib/agent/research-helpers"),
            finnhub: async () => ({ data: null, error: "replay" }),
          }),
        },
      }),
    );
    expect(refused).toBe(false);
    const order = (db.store.order as Array<Record<string, unknown>>)[0];
    expect(order).toMatchObject({ status: "AWAITING_APPROVAL", triggerIds: [fx.run.parameters.triggerId], firedLine: FIRED_LINE, expiresAt: new Date("2026-10-02T20:00:00Z"), proposedPrice: 113.71 });
  });
});
