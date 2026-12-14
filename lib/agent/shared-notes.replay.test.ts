/**
 * shared-notes.replay.test.ts: a shared note through the real entry points.
 * The owner writes one note to two stocks with write_note; get_theses then
 * reads it on both stocks, and reads a note to the account once per read.
 * Against the doubled database.
 */
import { replayTool, thesisRow, REPLAY_USER_ID } from "@/lib/replay";
import { thesesIn } from "@/lib/agent/stock-table";

const NOW = new Date("2026-11-02T13:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const FAKE: Parameters<typeof jest.useFakeTimers>[0] = {
  now: NOW,
  doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"],
};
/** The shared notes the store holds after the call. */
const notesIn = async (db: unknown) => (await (db as { sharedNote: { findMany: (a: object) => Promise<unknown[]> } }).sharedNote.findMany({})) as Array<Record<string, unknown>>;

/** A watch with no view and a wake, quiet until something lists it. */
const watch = (id: string, ticker: string) =>
  thesisRow({
    id, ticker, status: "WATCHING", direction: null, horizon: "COMPOUNDER", setupId: null,
    coreBelief: null, keyAssumptions: [], invalidationConds: [], bullCase: null, bearCase: null, scoring: null, conviction: null, convictionRationale: null,
    entryPrice: null, targetPrice: null, stopLoss: null, researchUpdatedAt: null, createdAt: ago(3), lastReviewedAt: null,
    triggers: [{ id: `wake_${ticker}`, action: "REVIEW", source: "AGENT", predicate: { watch: "price", is: "below", value: 1 }, rationale: "r"}],
  });

const sharedNote = (over: Record<string, unknown>) => ({
  id: "note_vote", userId: REPLAY_USER_ID, author: "MARKET_REVIEWER", runId: "run_pm",
  body: "Tomorrow's vote puts data-center opposition on the ballot.", audience: "STOCKS", analystId: null,
  tickers: ["MU", "GEV"], eventDate: "2026-11-03", pinnedUntil: new Date(NOW.getTime() + 2 * DAY), createdAt: ago(0.05),
  ...over,
});

describe("write_note to two stocks at once", () => {
  beforeAll(() => jest.useFakeTimers(FAKE));
  afterAll(() => jest.useRealTimers());

  it("saves one shared note, pinned, and says what it changed on save", async () => {
    const { result, db, crashed } = await replayTool("write-note", "writeNoteTool", {
      ctx: { runMode: "PRINCIPAL_CHAT", analystId: undefined },
      args: {
        note: "The vote is tomorrow and these two ride the data-center story. Size them for it.",
        tickers: ["mu", "GEV"],
        pinned_until: "2026-11-04",
        about_date: "Nov 3",
      },
    });
    expect(crashed).toBe(false);
    const rows = await notesIn(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ author: "OWNER", audience: "STOCKS", tickers: ["MU", "GEV"], eventDate: null });
    expect((result as { summary: string }).summary).toContain("Note written to $MU, $GEV, until 2026-11-04");
    expect((result as { summary: string }).summary).toContain('the date "Nov 3" was dropped (YYYY-MM-DD only)');
  });

  it("a note to the account with no end lasts a week", async () => {
    const { result, db } = await replayTool("write-note", "writeNoteTool", {
      ctx: { runMode: "PRINCIPAL_CHAT", analystId: undefined },
      args: { note: "Fed on Wednesday; nothing new on margin until after it.", whole_account: true },
    });
    const rows = (await notesIn(db)) as Array<{ audience: string; pinnedUntil: Date }>;
    expect(rows[0].audience).toBe("ACCOUNT");
    expect(rows[0].pinnedUntil.getTime()).toBe(NOW.getTime() + 7 * DAY);
    expect((result as { summary: string }).summary).toContain("Note written to every run, until 2026-11-09");
  });
});

describe("get_theses reads the notes", () => {
  beforeAll(() => jest.useFakeTimers(FAKE));
  afterAll(() => jest.useRealTimers());

  type Read = { data: { stocks?: { rows: Array<{ ticker: string; situations: string[]; thesis?: Record<string, unknown> }> }; notes?: string[] } };
  async function read(seed: Record<string, unknown[]>, args: Record<string, unknown> = { limit: 50 }) {
    const { result, crashed } = await replayTool("get-theses", "getTheses", {
      seed: { thesis: [watch("t_mu", "MU"), watch("t_gev", "GEV"), watch("t_v", "V")], ...seed } as never,
      args,
      ctx: { runMode: "MORNING_PLAN" },
      quotes: { MU: 850, GEV: 900, V: 420 },
    });
    if (crashed) throw new Error(`get_theses crashed: ${JSON.stringify(result).slice(0, 1500)}`);
    return (result as unknown as Read).data;
  }
  // Each stock's thesis in the read's one list (at row or full).
  const listed = (d: Read["data"], id: string) => thesesIn(d).find((t) => t.id === id);
  // The stocks whose table row names a situation.
  const inASituation = (d: Read["data"]) => (d.stocks?.rows ?? []).filter((r) => r.situations.length > 0).map((r) => r.ticker);

  it("a pinned note puts no stock on the list: every stock stays in no situation, and no run is asked to answer it", async () => {
    const d = await read({ sharedNote: [sharedNote({})] }, { limit: 50, detail: "row" });
    expect(inASituation(d)).toEqual([]);
    expect((d.stocks?.rows ?? []).map((r) => r.ticker).sort()).toEqual(["GEV", "MU", "V"]);
    expect(d.notes).toBeUndefined();
  });

  it("a look at a covered stock reads the note above its lines; a stock outside it reads nothing of it", async () => {
    const d = await read({ sharedNote: [sharedNote({})] }, { tickers: ["MU", "V"] });
    expect(listed(d, "t_mu")?.situations).toEqual([]);
    expect(String(listed(d, "t_mu")?.context)).toContain("Agent note to MU, GEV, about 2026-11-03");
    expect(String(listed(d, "t_v")?.context ?? "")).not.toContain("Agent note");
  });

  it("a note to the account is read once, at the top of the read", async () => {
    const d = await read({ sharedNote: [sharedNote({ id: "note_fed", audience: "ACCOUNT", tickers: [], eventDate: "2026-12-09", body: "Fed decision Dec 9; the market prices a rise." })] });
    expect(d.notes).toHaveLength(1);
    expect(d.notes?.[0]).toContain("Agent note to the whole account, about 2026-12-09");
    expect(inASituation(d)).toEqual([]);
  });
});
