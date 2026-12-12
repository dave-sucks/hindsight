/**
 * The owner's yes in his chat (lib/agent/owners-yes.ts), through the real tool: with "Agents can only tighten a stop
 * or a Stop watching line" on, an edit_triggers call that takes a watch's Stop watching line off while its buy stays
 * asks him in his chat (the SDK's tool approval) instead of being refused. Approve runs it as his yes, and its Activity
 * line says so; no answer writes nothing. Every other run keeps the refusal, and an impossible call is never asked.
 *
 * EME and ACN, Dec 2026: in the owner's chat the agent took off both stocks' Stop watching lines at his word, and
 * both were refused by his own setting, with no way for him to say yes from the chat.
 */
import { replayTool, thesisRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";

const THESIS = "eme_watch";
const WATCH = [
  { id: "buy", action: "ENTER", source: "AGENT", predicate: { watch: "price", is: "below", value: 560 }, rationale: "The pullback to the shelf." },
  { id: "sw", action: "STOP_WATCHING", source: "AGENT", predicate: { watch: "price", is: "below", value: 520, settings: { close: true } }, rationale: "A close under the shelf breaks the base." },
];
const CHAT = { runMode: "PRINCIPAL_CHAT", analystId: REPLAY_ANALYST_ID };
const call = (args: Record<string, unknown>, ctx: Record<string, unknown> = CHAT, approve?: boolean) =>
  replayTool("edit-triggers", "editTriggers", {
    seed: { thesis: [thesisRow({ id: THESIS, ticker: "EME", status: "WATCHING", direction: "LONG", analystId: REPLAY_ANALYST_ID, triggers: WATCH as Row[] })] },
    args: { thesis_id: THESIS, ...args },
    ctx,
    quotes: { EME: 600 },
    approve,
  });
const TAKE_OFF = { remove: [{ id: "sw", reason: "No line under it until the report is out" }] };
type Op = { id: string; ok: boolean; op: string; reason?: string; ownersYes?: true };
const opsOf = (r: Awaited<ReturnType<typeof call>>) => ((r.result.data?.trigger_ops ?? []) as Op[]);
const ids = (r: Awaited<ReturnType<typeof call>>) => ((r.db.store.thesis[0] as { triggers: Array<{ id: string }> }).triggers ?? []).map((t) => t.id);
const activity = (r: Awaited<ReturnType<typeof call>>) =>
  (r.db.store.thesisUpdate ?? []).flatMap((u) => ((u.fieldChanges as { triggerOps?: { to: Array<{ text: string }> } })?.triggerOps?.to ?? []).map((o) => o.text));

describe("in the owner's chat, an edit his setting keeps for him asks him", () => {
  it("taking the Stop watching line off a watch that keeps its buy asks him, with the trigger's sentence and the agent's reason, and writes nothing until he answers", async () => {
    const r = await call(TAKE_OFF);
    expect(r.asked).toEqual({ ask: `Take off EME's "Stop watching if below $520 · only on the close"?`, why: "No line under it until the report is out." });
    expect(r.ran).toBe(false);
    expect(ids(r)).toEqual(["buy", "sw"]);
    expect(activity(r)).toEqual([]);
  });

  it("on his Approve the line comes off as his yes, the agent's reason kept, and its Activity line says so", async () => {
    const r = await call(TAKE_OFF, CHAT, true);
    expect(r.ran).toBe(true);
    expect(opsOf(r)).toEqual([expect.objectContaining({ op: "remove", ok: true, ownersYes: true })]);
    expect(ids(r)).toEqual(["buy"]);
    expect(activity(r)).toEqual(["Removed: Stop watching if below $520 · only on the close, with your yes in the chat"]);
  });

  it("an edit his setting doesn't keep is not asked: it runs as before", async () => {
    const r = await call({ edit: [{ id: "buy", rationale: "Still the shelf." }] });
    expect(r.asked).toBeNull();
    expect(r.ran).toBe(true);
    expect(opsOf(r)).toEqual([expect.objectContaining({ op: "edit", ok: true })]);
    expect(opsOf(r)[0].ownersYes).toBeUndefined();
  });

  it("an impossible edit is never asked: an id the stock doesn't carry gets its refusal", async () => {
    const r = await call({ remove: [{ id: "not-a-trigger", reason: "Gone." }] });
    expect(r.asked).toBeNull();
    expect(opsOf(r)).toEqual([expect.objectContaining({ ok: false, reason: expect.stringContaining("is not on this stock") })]);
  });

  it("an action the stock can't take is never asked: a sale on a watch gets its refusal", async () => {
    const r = await call({ add: [{ action: "EXIT", predicate: { watch: "price", is: "below", value: 500 }, rationale: "Out under the base." }] });
    expect(r.asked).toBeNull();
    expect(opsOf(r).every((o) => o.ok === false)).toBe(true);
  });
});

describe("every other run keeps the refusal, word for word", () => {
  const runs: Array<[string, Record<string, unknown>]> = [
    ["a morning run", { runMode: "MORNING_PLAN", analystId: REPLAY_ANALYST_ID }],
    ["a trigger run", { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "EME", thesisId: THESIS, triggerId: "" } }],
    ["the Writer", { runMode: "RESEARCH_RUN", analystId: REPLAY_ANALYST_ID }],
  ];
  it.each(runs)("%s: the same call is refused, not asked, and nothing comes off", async (_name, ctx) => {
    const r = await call(TAKE_OFF, ctx);
    expect(r.asked).toBeNull();
    expect(r.ran).toBe(true);
    expect(opsOf(r)).toEqual([expect.objectContaining({ op: "remove", ok: false, reason: expect.stringContaining("comes off only with the stock's buy") })]);
    expect(ids(r)).toEqual(["buy", "sw"]);
  });
});
