/**
 * The row is one table (ROW_FIELDS): the same fields whatever the stock's
 * situation and whoever reads it. A field is included always, when the stock
 * has it, or when the read asks for it.
 */
import { ROW_FIELDS, rowForModel } from "@/lib/agent/row-for-model";
import { SITUATIONS, type SituationCode } from "@/lib/agent/situations";

type Row = Record<string, unknown>;

// MU on 2026-11-23: held, a sale signal up; its row had 11 fields under the per-situation map and its assumptions were not among them (its KPIs, since 2026-11-24).
const mu = (over: Row = {}): Row => ({
  id: "t_mu", ticker: "MU", status: "HOLDING", direction: "LONG", setupId: "COMPOUNDER_ACCUMULATION", outlook: "NEUTRAL", conviction: "MEDIUM",
  company: "Micron makes memory chips.", coreBelief: "HBM supply stays short.", kpis: ["HBM margin holds", "A guidance cut"],
  convictionRationale: "The next report decides it.", outlookReason: "Volatile until Dec 17.",
  bullCase: { bullets: [{ text: "Contracted pricing." }] }, bearCase: { bullets: [{ text: "Cycle rolls over." }] }, snapshot: { text: "A long summary." },
  context: "the Activity list", triggers: [{ id: "f", says: "Sell if below $804" }], history: [{ id: "u1", timestamp: "2026-11-02T15:00:00.000Z", summary: "Edited a trigger on MU" }],
  position: { quantity: 11, avgCost: 911.42, openedAt: "2026-10-01T14:00:00.000Z", peakPrice: 1100 }, price: { current: 708.2, dayChangePct: 19.1 },
  setup: { id: "COMPOUNDER_ACCUMULATION", name: "Compounder accumulation", lines: ["Fails on a guidance cut."] },
  situations: ["SALE_FIRED"], ...over,
});

describe("the row", () => {
  it("is the same fields whatever situation the stock is in", () => {
    const keys = (codes: SituationCode[]) => Object.keys(rowForModel(mu({ situations: codes }))).filter((k) => k !== "situations");
    const sale = keys(["SALE_FIRED"]);
    for (const code of Object.keys(SITUATIONS) as SituationCode[]) expect([code, keys([code])]).toEqual([code, sale]);
    expect(keys([])).toEqual(sale);
    expect(sale).toEqual(expect.arrayContaining(["company", "kpis", "conviction_rationale", "opinion", "triggers"]));
    // The position and the move since the watch began are the stock's table line's (Position, Since), never the row's (positions design, PR 7b).
    for (const k of ["position", "watched"]) expect([k, sale.includes(k)]).toEqual([k, false]);
  });

  it("carries the long research in full, never at a row's depth, and the Activity once, as said (ER-150, PR 5)", () => {
    const row = rowForModel(mu(), { depth: "row" });
    for (const k of ["bear_case", "history", "company"]) expect([k, k in row]).toEqual([k, false]);
    const full = rowForModel(mu());
    expect(full).toMatchObject({ bear_case: ["Cycle rolls over."] });
    // A bull case saved before it left the save is never sent.
    expect("bull_case" in full).toBe(false);
    expect("history" in full).toBe(false);
    expect("snapshot" in full).toBe(false);
  });

  it("includes a field the stock has and leaves off one it doesn't: the paper record on a promoted stock", () => {
    const watch = rowForModel(mu({ status: "WATCHING", position: null, floorId: "t_floor" }));
    expect("paper_record" in watch).toBe(false);
    expect(rowForModel(mu({ status: "PROMOTED", position: null, paperTenureDays: 41, paperRealizedPnl: 812.5, paperReviewCount: 3 })).paper_record).toBe("held 41 days on paper, realized $812.50, 3 reviews");
    // The row names its playbook on the stock line and carries none of its text: that is the playbook's own, up front
    // or one read away (ER-150).
    const named = rowForModel(mu({ setupId: "COMPOUNDER_ACCUMULATION", setup: { id: "COMPOUNDER_ACCUMULATION", name: "Compounder accumulation", lines: ["Fails on a guidance cut."] } }));
    for (const k of ["playbook_checks", "setup"]) expect([k, k in named]).toEqual([k, false]);
    // A stock filed under none and one never filed both say "none", the word the stock table's Playbook column says (playbookName); never the tools' "NONE".
    expect(String(rowForModel(mu({ setupId: "NONE" })).stock)).toBe("MU · held · long · none · outlook neutral · conviction MEDIUM");
    expect(String(rowForModel(mu({ outlook: "VERY_BEARISH" })).stock)).toContain(" · outlook very bearish · ");
    expect(String(rowForModel(mu({ setupId: null })).stock)).toContain(" · none · ");
  });

  it("every field says what it is and when it is included, once", () => {
    const keys = ROW_FIELDS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const f of ROW_FIELDS) expect([f.key, f.what.length > 0 && f.when.length > 0]).toEqual([f.key, true]);
    // Each field's depth (docs/plans/TOOLS.md §2): what a line, a row and only the full read carry.
    expect(ROW_FIELDS.filter((f) => f.from === "line").map((f) => f.key)).toEqual(["stock", "id", "analyst", "situations"]);
    expect(ROW_FIELDS.filter((f) => f.from === "full").map((f) => f.key)).toEqual(["company", "bear_case", "supersededBy", "paper_record"]);
    expect(ROW_FIELDS.filter((f) => f.atRow).map((f) => f.key)).toEqual(["triggers", "belief", "opinion", "conviction_rationale", "said"]);
  });
});
