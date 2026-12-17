/**
 * get-theses.row-facts.replay.test.ts — the facts the row lacked (step 8,
 * the first pull request): the open position, the orders awaiting approval,
 * the price with the day's change, the chart numbers the trigger check reads,
 * and the rules the stock inherits. They land on the saved full row, off the
 * one load (work-inputs.ts), and the one builder (rowForModel) writes the
 * model's lines from them.
 *
 * Through the real get_theses execute and its real model-output hook. The
 * tool is imported after the replay has doubled the database, as the other
 * read tests do: imported before, the real client is reached.
 */
import { replayTool, thesisRow, positionRow, thesisUpdateRow, agentConfigRow, REPLAY_ANALYST_ID, REPLAY_USER_ID } from "@/lib/replay";
import { thesesIn } from "@/lib/agent/stock-table";

const AAA_POSITION = () => positionRow({ id: "pos_aaa", symbol: "AAA", avgCost: 100, quantity: 10, openedAt: ago(20), peakPrice: 112 });

// A fixed clock inside the session (Wednesday 2026-10-07, 2 PM ET): the day's
// change and its stamp are what a quote carries while the market is open, so
// the test reads the same at any hour. Set before the dates below are made.
jest.useFakeTimers({
  now: new Date("2026-10-07T18:00:00Z"),
  doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
});
afterAll(() => jest.useRealTimers());

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const rung = (id: string, action: string, predicate: unknown, cooldownDays = 1) => ({ id, action, predicate, rationale: "r", cooldownDays, source: "AGENT" });

/** Sixty closes climbing to $89.50, so RSI and the 5- and 20-day moves have something to read. */
const closes = Array.from({ length: 60 }, (_, i) => 60 + i * 0.5);
const snapshot = {
  asOf: day(ago(1)),
  sma: { 20: 85.25, 50: 78.1, 150: null, 200: 70.4 },
  high20: 90, low20: 80, high52w: 95, low52w: 50,
  volumeAvg20: 1_200_000,
  closes,
  rsVsSpy: { "1M": 3.2, "3M": -1.1, "6M": null },
  gaps: [],
  atr14: 2.15,
};

/** AAA: held, its floor fired with an add waiting for approval, research stale, so it is in a situation (a waiting sale would leave it in none); BBB: watched and in none. */
const seed = (more: { thesis?: Array<Record<string, unknown>>; order?: Array<Record<string, unknown>> } = {}) => ({
  agentConfig: [agentConfigRow({ triggers: [rung("analyst-clock", "REVIEW", { watch: "repeat", value: 7 }, 7)] })],
  thesis: [
    thesisRow({ id: "t_aaa", ticker: "AAA", status: "HOLDING", lastReviewedAt: ago(1), researchUpdatedAt: ago(60), triggers: [rung("floor-aaa", "EXIT", { watch: "price", is: "below", value: 95 })] }),
    thesisRow({ id: "t_bbb", ticker: "BBB", status: "WATCHING", createdAt: ago(5), lastReviewedAt: ago(1), researchUpdatedAt: ago(1), triggers: [rung("buy-bbb", "ENTER", { watch: "price", is: "above", value: 36 })] }),
    ...(more.thesis ?? []),
  ],
  position: [AAA_POSITION()],
  // Every order has its position in production; the waiting trade's line (get_trades') joins it.
  order: [
    { position: { ...AAA_POSITION(), analyst: { name: "Replay Analyst" } }, id: "o_add", positionId: "pos_aaa", userId: REPLAY_USER_ID, environment: "PAPER", symbol: "AAA", side: "BUY", quantity: 10, status: "AWAITING_APPROVAL", intent: "ADD", thesisId: "t_aaa", createdAt: ago(0.1), expiresAt: new Date(Date.now() + 0.9 * DAY), rationale: "Adding on the reclaim of the 50-day.", proposedPrice: 95, triggerIds: [] },
    { id: "o_old", positionId: "pos_aaa", userId: REPLAY_USER_ID, environment: "PAPER", symbol: "AAA", side: "SELL", quantity: 10, status: "EXPIRED", intent: "CLOSE", thesisId: "t_aaa", createdAt: ago(3), expiresAt: ago(2) },
    ...(more.order ?? []),
  ],
  tickerIndicators: [{ id: "ind_aaa", ticker: "AAA", asOf: snapshot.asOf, computedAt: ago(0.5), volumeFeed: "sip", snapshot }],
  thesisUpdate: [thesisUpdateRow({ id: "fire", thesisId: "t_aaa", type: "TRIGGER_FIRED", triggerId: "floor-aaa", runId: null, timestamp: ago(0.05) })],
});

type Tool = typeof import("@/lib/agent/tools/get-theses");

async function read(args: { limit?: number; tickers?: string[]; detail?: string } = { limit: 50, detail: "row" }, more: Parameters<typeof seed>[0] = {}) {
  const { result, crashed, loaded } = await replayTool("get-theses", "getTheses", { seed: seed(more), args, quotes: { AAA: 91, BBB: 33 } });
  if (crashed) throw new Error(`get_theses crashed: ${JSON.stringify(result).slice(0, 2000)}`);
  // From the module this case loaded: one loaded out here would keep this case's database for every case after it.
  const mod = loaded as Tool;
  const tool = mod.getTheses({ runId: "r", userId: REPLAY_USER_ID, analystId: REPLAY_ANALYST_ID } as never) as unknown as {
    toModelOutput: (o: { toolCallId: string; input: unknown; output: unknown }) => { type: string; value: unknown };
  };
  // What the model's text is written from (thesesText): the read at its depth.
  const model = mod.thesesForModel(result.data as Record<string, unknown>, args as never);
  // What the tool sends: that read as text, rows and all; no JSON (ER-150 item 7).
  const sent = tool.toModelOutput({ toolCallId: "c1", input: args, output: result });
  expect(sent).toEqual({ type: "text", value: mod.thesesText((result as { summary?: string }).summary, model) });
  const screen = result.data as Record<string, unknown>;
  // The screen's row has a ticker; the model's row opens with its stock line.
  const row = (rows: Array<Record<string, unknown>>, ticker: string) => rows.find((t) => t.ticker === ticker || String(t.stock ?? "").startsWith(`${ticker} ·`)) as Record<string, unknown>;
  // Each thesis as the model reads it in its block, at the read's depth.
  const modelRows = mod.rowsForModel(result.data as Record<string, unknown>, args as never);
  return { mod, model, screen, screenRow: row(thesesIn(screen), "AAA"), modelRow: row(modelRows, "AAA") };
}

/** A stock's block in a read at row or full: its heading, the stock as get_stocks gives it (its line, its chart line, its data), then our thesis. */
const blockOf = (model: Record<string, unknown>, ticker: string) => ((model.stocks as string[]) ?? []).find((b) => b.startsWith(`### ${ticker}\n`)) ?? "";
const chartIn = (block: string) => block.split("\n").filter((l) => /^[A-Z]+: as of the /.test(l));

describe("get_theses — the facts on the saved row", () => {
  it("the saved full row carries the position, the proposal, the chart and the inherited rules; the price is the stock's", async () => {
    const { screenRow } = await read();
    expect(screenRow.position).toEqual({ quantity: 10, avgCost: 100, openedAt: expect.any(Date), peakPrice: 112 });
    // Only the order still awaiting approval; the expired one is not a proposal.
    expect(screenRow.proposals).toEqual([
      {
        id: "o_add", side: "BUY", intent: "ADD", direction: "LONG", quantity: 10, createdAt: expect.any(Date), expiresAt: expect.any(Date), rationale: "Adding on the reclaim of the 50-day.", proposedPrice: 95, triggerIds: [], firedLine: null, limitPrice: null, orderWords: "Market, Day", floor: null,
        // Its line, as get_trades gives it: the row says the trade in these words.
        line: expect.stringMatching(/^AAA · Add 10 sh · (?:\$[\d,]+, [\d.]+% of the account · )?Replay Analyst · proposed \w{3} \d+ at \$95\.00 · waiting for the owner, until \w{3} \d+'s close · /),
      },
    ]);
    expect(screenRow).not.toHaveProperty("price");
    const chart = screenRow.chart as Record<string, unknown>;
    expect(chart.asOf).toBe(snapshot.asOf);
    expect(chart).toMatchObject({ sma20: 85.25, sma50: 78.1, sma200: 70.4, high52w: 95, low20: 80, volumeAvg20: 1_200_000, atr14: 2.15, rsVsSpy1M: 3.2, rsVsSpy3M: -1.1 });
    // The live price against the closes: up from $87.50 five sessions back and $80 twenty back.
    expect(chart.move5dPct).toBeCloseTo(4.0, 1);
    expect(chart.move20dPct).toBeCloseTo(13.8, 1);
    expect(typeof chart.rsi14).toBe("number");
    // The analyst's clock is inherited; the stock's own floor is in `triggers`, not here.
    const inherited = screenRow.inheritedTriggers as Array<{ id: string; says: string; level: string }>;
    expect(inherited.map((x) => [x.id, x.level])).toEqual([["analyst-clock", "ANALYST"]]);
    expect(inherited[0].says).toMatch(/review/i);
    expect((screenRow.triggers as Array<{ id: string }>).map((x) => x.id)).toEqual(["floor-aaa"]);
  });

  it("the model's row is the short row written from them, never the raw facts", async () => {
    const { mod, model, modelRow } = await read();
    // The raw facts never reach the model; the position is the stock's table line's (Position), never the row's.
    for (const k of ["proposals", "inheritedTriggers", "position"]) expect(modelRow).not.toHaveProperty(k);
    // The price and the chart are the stock's: get_stocks' line and chart line, in its block (ER-150 item 3). AAA's
    // block sends the chart line, as a read by name does.
    for (const k of ["price", "chart"]) expect(modelRow).not.toHaveProperty(k);
    const aaa = blockOf(model, "AAA");
    const charts = chartIn(aaa);
    const byName = await read({ tickers: ["AAA"], detail: "full" });
    const named = byName.modelRow;
    expect(charts).toEqual(chartIn(blockOf(byName.model, "AAA")));
    expect(charts).toHaveLength(1);
    expect(mod.ROW_FACTS).toContain("inheritedTriggers");
    // The position, one fact a field, in the one writer's words: the shares, the gain, then the rest; what we paid is get_positions'.
    expect(aaa).toMatch(/^Shares: 10$/m);
    expect(aaa).not.toMatch(/^Cost:/m);
    expect(aaa).toMatch(/^Gain: -9\.0%$/m);
    expect(aaa).toMatch(/^Position: worth \$910 \(-\$90(, \+\$0 on the day)?\)(, [\d.]+% of the account)?; high since we bought \$112\.00, now 18\.8% under it$/m);
    // The trade that waits: when and at what price, the move since, its expiry, and its reason.
    expect(modelRow.proposal_waiting).toMatch(/^AAA · Add 10 sh · (?:\$[\d,]+, [\d.]+% of the account · )?Replay Analyst · proposed \w{3} \d+ at \$95\.00 · waiting for the owner, until \w{3} \d+'s close · .*\$91\.00.*, −4\.2% since; S&P not priced · id o_add; its order Market, Day\n  Reason: Adding on the reclaim of the 50-day\.$/);
    // The price is get_stocks' line's, for a read by name too, said once.
    expect(blockOf(byName.model, "AAA")).toMatch(/^AAA · Ours held · Price \$91\.00 · /m);
    expect(blockOf(byName.model, "AAA").match(/\$91\.00/g)?.length).toBeGreaterThan(0);
    expect(charts[0]).toMatch(/^AAA: as of the \d{4}-\d\d-\d\d close: 20d \$85\.25 · 50d \$78\.10 · 200d \$70\.40 · RSI \d+ \(14-day, from the closes and the live price\) · ATR \$[\d.]+ \([\d.]+% of the price\) · 20d range \$80\.00–\$90\.00 · 52w range /);
    const triggers = modelRow.triggers as string[];
    expect(triggers).toHaveLength(2);
    // The floor with where the price is against it, priced by the trigger check's reader.
    expect(triggers[0]).toMatch(/^Sell if below \$95.* · met now, the price 4\.2% under it .*\[id floo\]$/);
    // AAA holds nothing of its own but the floor, and its row says so.
    expect(triggers[1]).toBe("No holding trigger besides the floor.");
    // The analyst's clock has not fired on this stock: it is said once above the rows, with no id, at row and in full.
    expect(model.inherited).toEqual(["Every holding also inherits these rules from its analyst and the account: Review every 7 days."]);
    expect(byName.model.inherited).toEqual(model.inherited);
    expect(named.triggers).toEqual(triggers);
  });

  it("the stock's own waiting trade leaves its playbook to the row's first line; one under another thesis names its own", async () => {
    // Another analyst's buy waits on AAA under its own thesis, on another playbook.
    const other = {
      thesis: [thesisRow({ id: "t_other", ticker: "AAA", status: "WATCHING", setupId: "PEAD", analystId: "analyst_other" })],
      order: [
        { position: { ...positionRow({ id: "pos_other", symbol: "AAA", quantity: 0, avgCost: 0, analystId: "analyst_other" }), analyst: { name: "Other Analyst" } }, id: "o_other", positionId: "pos_other", userId: REPLAY_USER_ID, environment: "PAPER", symbol: "AAA", side: "BUY", quantity: 5, status: "AWAITING_APPROVAL", intent: "OPEN", thesisId: "t_other", createdAt: ago(0.2), expiresAt: new Date(Date.now() + 0.9 * DAY), proposedPrice: 92, triggerIds: [] },
      ],
    };
    const { modelRow } = await read({ tickers: ["AAA"], detail: "full" }, other);
    // AAA's playbook, said once: on the row's first line. Its own trade's line is get_trades' without it.
    expect(String(modelRow.stock)).toMatch(/^AAA · held · long · Base breakout · /);
    expect(String(modelRow.proposal_waiting)).toMatch(/^AAA · Add 10 sh · (?:\$[\d,]+, [\d.]+% of the account · )?Replay Analyst · proposed /);
    expect(String(modelRow.proposal_waiting)).not.toContain("playbook");
    // The other thesis's trade is on its own playbook, and its line says which.
    expect(String(modelRow.waiting_elsewhere)).toMatch(/^AAA · Buy 5 sh · (?:\$[\d,]+, [\d.]+% of the account · )?Other Analyst · playbook Post-earnings drift · proposed /);
  });

  it("a stock in no situation is a line of the stock table at line, and a block like any other at row", async () => {
    const lines = await read({ limit: 50, detail: "line" });
    expect((lines.model.stocks as string[]).find((l) => l.startsWith("BBB"))).toMatch(/^BBB \| watch \| \$33\.00 \| /);
    expect(thesesIn(lines.screen)).toHaveLength(0);

    const { model, screen } = await read();
    const bbb = ((screen.stocks as { rows: Array<{ ticker: string; situations: string[]; thesis?: Record<string, unknown> }> }).rows).find((r) => r.ticker === "BBB")!;
    expect(bbb.situations).toEqual([]);
    expect(bbb.thesis).toBeDefined();
    const block = blockOf(model, "BBB");
    // The stock as get_stocks gives it, then our thesis on it.
    expect(block).toMatch(/^BBB · Ours watch · Price \$33\.00 · /m);
    expect(block).toMatch(/^## Our thesis on \$BBB$/m);
    expect(block).not.toMatch(/^Industry:/m);
    // An empty cell is left out of a block: no situation said.
    expect(block).not.toMatch(/^Situation:/m);
    expect(model).not.toHaveProperty("quiet_theses");
  });
});
