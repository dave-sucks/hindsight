/**
 * get_theses' filters and sort (ER-150, PR 2): a part of the list is the same list read another way,
 * one playbook's stocks, the stocks in a situation, never a new field. Through the real execute and its
 * model-output hook, over the replay's stand-in database.
 */
import { replayTool, thesisRow, positionRow } from "@/lib/replay";

/** A watch whose review is due (the "review" situation), on the base breakout playbook. */
const syk = () =>
  thesisRow({
    id: "t_syk", ticker: "SYK", status: "WATCHING", direction: "LONG", setupId: "BASE_BREAKOUT",
    lastReviewedAt: new Date(Date.now() - 40 * 86_400_000),
    triggers: [{ id: "t_clock", action: "REVIEW", predicate: { watch: "repeat", value: 30 }, rationale: "Monthly." }],
  });
/** A held stock with nothing due, on the compounder playbook. */
const ceg = () =>
  thesisRow({
    id: "t_ceg", ticker: "CEG", status: "HOLDING", direction: "LONG", setupId: "COMPOUNDER_ACCUMULATION",
    lastReviewedAt: new Date(Date.now() - 2 * 86_400_000),
    triggers: [{ id: "c_floor", action: "EXIT", predicate: { watch: "price", is: "below", value: 262 }, rationale: "Under the gain." }],
  });
/** A watch with no playbook. */
const nvda = () => thesisRow({ id: "t_nvda", ticker: "NVDA", status: "WATCHING", direction: "LONG", setupId: null, lastReviewedAt: new Date(Date.now() - 86_400_000), triggers: [] });
/** A watch its run filed under none fits: its row says "none", the same as a stock never filed under one. */
const amd = () => thesisRow({ id: "t_amd", ticker: "AMD", status: "WATCHING", direction: "LONG", setupId: "NONE", lastReviewedAt: new Date(Date.now() - 86_400_000), triggers: [] });

async function read(args: Record<string, unknown>) {
  const { result } = await replayTool("get-theses", "getTheses", {
    seed: { thesis: [syk(), ceg(), nvda(), amd()], position: [positionRow({ id: "p_ceg", symbol: "CEG", avgCost: 270 })] },
    ctx: { runMode: "MORNING_PLAN" },
    args,
    quotes: { SYK: 273, CEG: 280, NVDA: 180, AMD: 150 },
  });
  const { getTheses } = await import("@/lib/agent/tools/get-theses");
  type ForModel = { toModelOutput: (o: { toolCallId: string; input: unknown; output: unknown }) => { value: { data?: Record<string, unknown> } } };
  const model = (getTheses({ runId: "r", userId: "u", analystId: "a", runMode: "MORNING_PLAN" } as never) as unknown as ForModel).toModelOutput({ toolCallId: "c1", input: args, output: result }).value.data ?? {};
  // The stocks a list's table names, in its order.
  const tickers = ((model.stocks as string[] | undefined) ?? []).filter((l) => / \| /.test(l) && !l.startsWith("Stock | ")).map((l) => l.split(" | ")[0]);
  return { result, model, tickers };
}

describe("get_theses — a part of the list", () => {
  it("reads one playbook's stocks, by its name or its id, and none for the stocks with none: never filed under one, or filed under none fits", async () => {
    expect((await read({ playbook: "Compounder accumulation" })).tickers).toEqual(["CEG"]);
    expect((await read({ playbook: "base_breakout" })).tickers).toEqual(["SYK"]);
    expect((await read({ playbook: "none" })).tickers.sort()).toEqual(["AMD", "NVDA"]);
  });

  it("names the playbooks when it knows none by that name", async () => {
    const { result } = await read({ playbook: "Moonshots" });
    expect(result.summary).toMatch(/^No playbook is named Moonshots\. The playbooks: Base breakout, .*; or none\.$/);
  });

  it("reads the stocks in a situation, by the name a row gives, in any case", async () => {
    expect((await read({ situation: ["Review"] })).tickers).toEqual(["SYK"]);
    const { result } = await read({ situation: ["moon"] });
    expect(result.summary).toMatch(/^No situation is named moon\. The situations: promoted to live, possible sell, /);
  });
});
