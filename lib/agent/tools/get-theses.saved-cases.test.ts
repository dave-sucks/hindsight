/**
 * get-theses.saved-cases.test.ts — the saved cases carry the facts (step 8,
 * the first pull request), and the builder reads a recorded row the way it
 * reads the live one: the short row from the facts, the full row by rule,
 * the guidance from the rows' situations. Two recorded morning reads, through the real
 * model-output hook, with no database.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));

import { readFileSync } from "fs";
import { situationSaid, type SituationCode } from "@/lib/agent/situations";
import { ROW_FACTS, rowsForModel, thesesForModel } from "@/lib/agent/tools/get-theses";

const CASES = ["pbh-two-flags", "mu-earnings-review"];
/** PBH's reads, kept when its case was retired (expert review F3): its situations are gone, its rows still the builder's input. */
const PBH_READS = "lib/agent/__fixtures__/pbh-get-theses-2026-09-23.json";

type Row = Record<string, unknown>;
interface Read { input: unknown; output: { data: { theses: Row[]; quiet_theses?: Row[]; guidance?: unknown } } }

/** Every recorded get_theses result in a case, with the call that made it. */
function recordedReads(name: string): Read[] {
  if (name === "pbh-two-flags") return (JSON.parse(readFileSync(PBH_READS, "utf8")) as { reads: Read[] }).reads;
  const c = JSON.parse(readFileSync(`scripts/hero-cases/${name}.json`, "utf8")) as { messages: Array<{ role: string; content: unknown }> };
  const inputs = new Map<string, unknown>();
  const out: Read[] = [];
  for (const m of c.messages) {
    if (!Array.isArray(m.content)) continue;
    for (const p of m.content as Array<{ type: string; toolCallId: string; toolName?: string; input?: unknown; output?: { value?: Read["output"] } }>) {
      if (p.type === "tool-call") inputs.set(p.toolCallId, p.input);
      if (p.type === "tool-result" && p.toolName === "get_theses" && p.output?.value) out.push({ input: inputs.get(p.toolCallId), output: p.output.value });
    }
  }
  return out;
}

// The morning run made these reads: its own list carries what each situation asks.
/** A recorded read of the whole list was the work list's read: today it is the book's, at a row's depth. */
const today = (input: unknown) => {
  const i = (input ?? {}) as Record<string, unknown[] | undefined>;
  return i.tickers?.length || i.ids?.length ? input : { detail: "row" };
};
// What the model's text is written from (thesesText): the read at its depth, and each row at it.
const forModel = (read: Read) => thesesForModel(read.output.data as Record<string, unknown>, today(read.input) as never);
const rowsOf = (read: Read) => rowsForModel(read.output.data as Record<string, unknown>, today(read.input) as never);

const SHORT_KEYS = ["stock", "id", "situations", "said", "position", "proposal_waiting", "price", "floor_risk", "triggers", "belief", "assumptions", "would_prove_it_wrong", "bull_case", "bear_case", "conviction_rationale", "variant_view", "setup", "buyBlockedByFull", "heldThroughFloor", "supersededBy", "snapshot", "score", "chart", "research", "catalyst", "repeat", "note", "paper_record"];
const FULL_ONLY = ["score_notes", "history"];

describe.each(CASES)("the saved case %s", (name) => {
  const reads = recordedReads(name);

  it("has a recorded read whose every full row carries the facts and its situations, and no guidance text", () => {
    expect(reads.length).toBeGreaterThan(0);
    for (const read of reads) {
      expect(read.output.data.theses.length).toBeGreaterThan(0);
      for (const row of read.output.data.theses) {
        for (const k of ROW_FACTS) expect(row).toHaveProperty(k);
        expect(Array.isArray(row.situations)).toBe(true);
        expect(row).not.toHaveProperty("guidance");
      }
      expect(read.output.data).not.toHaveProperty("guidance");
    }
  });

  it("replays each row at the size its situations call for, with the guidance read off them", () => {
    for (const read of reads) {
      const model = forModel(read);
      const rows = rowsOf(read);
      for (const [i, row] of rows.entries()) {
        const recorded = read.output.data.theses[i];
        const keys = Object.keys(row);
        expect(keys[0]).toBe("stock");
        const full = (recorded.situations as string[]).some((c) => c === "QUIET_WATCH_WOKE");
        for (const k of keys) expect([...SHORT_KEYS, ...(full ? FULL_ONLY : [])]).toContain(k);
        if (!full) for (const k of FULL_ONLY) expect(row).not.toHaveProperty(k);
        // The raw facts never reach the model; three of their names are now lines of words.
        for (const k of ["proposals", "inheritedTriggers"]) expect(row).not.toHaveProperty(k);
        for (const k of ["position", "price", "chart"]) if (k in row) expect(typeof row[k]).toBe("string");
        expect(JSON.stringify(row)).not.toMatch(/\[(STRUCTURED|WEB)/);
        // The short row is smaller than the row the model used to read.
        if (!full) expect(JSON.stringify(row).length).toBeLessThan(JSON.stringify(recorded).length);
      }
      // The guidance is keyed by each situation's name, the words its tag on the row opens with.
      const codes = new Set(read.output.data.theses.flatMap((r) => (r.situations as SituationCode[]).map(situationSaid)));
      const named = ((read.input as { tickers?: string[]; ids?: string[] } | undefined)?.tickers?.length ?? 0) + ((read.input as { ids?: string[] } | undefined)?.ids?.length ?? 0) > 0;
      const sent = Object.keys((model.guidance ?? {}) as Record<string, string>);
      expect(sent.every((c) => codes.has(c))).toBe(true);
      // A read by ticker carries the same guidance as the same rows read as a list: what each situation asks, however the stocks were picked.
      if (named) expect(model.guidance).toEqual(thesesForModel(read.output.data as Record<string, unknown>, { detail: "row" }).guidance);
    }
  });
});

describe("PBH on 09-23, read through the builder", () => {
  it("its only rules are the account's four, and none carries an id, so nothing on its row names a rule that is not the stock's", () => {
    const read = recordedReads("pbh-two-flags")[0];
    const recorded = read.output.data.theses.find((r) => r.ticker === "PBH")!;
    expect(recorded.triggers).toEqual([]);
    const inherited = recorded.inheritedTriggers as Array<{ id: string; level: string; lastFiredAt?: string }>;
    expect(inherited.map((t) => t.level)).toEqual(["ACCOUNT", "ACCOUNT", "ACCOUNT", "ACCOUNT"]);
    expect(inherited.every((t) => !t.lastFiredAt)).toBe(true);
    const data = forModel(read);
    const row = rowsOf(read).find((r) => String(r.stock).startsWith("PBH ·"))!;
    // On the analyst's list, a rule every stock inherits that hasn't fired is said once above the rows, not on each (expert review 2.1).
    const lines = (row.triggers ?? []) as string[];
    expect(lines.some((l) => l.includes("inherited"))).toBe(false);
    const once = (data.inherited ?? []) as string[];
    for (const t of recorded.inheritedTriggers as Array<{ says: string }>) expect(once.join(" ")).toContain(t.says);
    for (const t of inherited) expect(JSON.stringify([row, once])).not.toContain(t.id);
    // A read by name says them once above its stock too, at either depth, still with no id.
    const byName = { ...(read.output.data as Record<string, unknown>), theses: [recorded] };
    const named = rowsForModel(byName, { tickers: ["PBH"] })[0];
    expect(((named.triggers ?? []) as string[]).filter((l) => /· inherited$/.test(l))).toHaveLength(0);
    const namedOnce = (thesesForModel(byName, { tickers: ["PBH"] } as never).inherited ?? []) as string[];
    for (const t of recorded.inheritedTriggers as Array<{ says: string }>) expect(namedOnce.join(" ")).toContain(t.says);
    for (const t of inherited) expect(JSON.stringify([named, namedOnce])).not.toContain(t.id);
  });
});

describe("KEYS on 11-25, a stock sold the day before, read through the builder", () => {
  it("names the sold stock's situation in words, as a row does: the model reads no code", () => {
    const read = recordedReads("keys-sold-in-the-fall").find((r) => Array.isArray((r.output.data as { sold_to_review?: unknown }).sold_to_review))!;
    const recorded = (read.output.data as unknown as { sold_to_review: Array<{ ticker: string; situations: SituationCode[] }> }).sold_to_review;
    expect(recorded.flatMap((x) => x.situations)).toContain("SOLD_ONE_REVIEW");
    const sold = forModel(read).sold_to_review as Array<{ ticker: string; situations: string[] }>;
    expect(sold.map((x) => x.ticker)).toEqual(recorded.map((x) => x.ticker));
    expect(sold.flatMap((x) => x.situations)).toEqual(recorded.flatMap((x) => x.situations).map(situationSaid));
    expect(JSON.stringify(sold)).not.toMatch(/\b[A-Z]+_[A-Z_]+\b/);
  });
});
