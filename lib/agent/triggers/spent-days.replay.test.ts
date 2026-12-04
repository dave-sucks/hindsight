/**
 * A spent named day comes off like a filled order, with one Activity line, at the first close pass after its fire was
 * answered (review of g-look-on-a-day). LLY: "Review on Dec 7, 2026" fired at 9:35 on Dec 7. Answered by a run that
 * day, the 4:20 close pass takes it off and leaves its "Review on Jan 15, 2027" and its floor. On Flag for Review the
 * fire waits for the Dec 8 morning run: the Dec 7 close leaves it, so that run reads what fired, and the Dec 8 close
 * takes it off.
 */
import { prismaDouble, thesisRow, type PrismaDouble, type Row } from "@/lib/replay";

let db: PrismaDouble;
jest.mock("@/lib/prisma", () => ({
  get prisma() {
    return db;
  },
}));

import { takeOffSpentDays } from "./spent-days";

const dec7 = { id: "lly-rd-day", action: "REVIEW", predicate: { watch: "from_date", is: "on", settings: { date: "2026-12-07" } }, rationale: "The R&D day.", lastFiredAt: "2026-12-07T14:35:00.000Z" };
const jan15 = { id: "lly-jan-15", action: "REVIEW", predicate: { watch: "from_date", is: "on", settings: { date: "2027-01-15" } }, rationale: "The Q4 report." };
const floor = { id: "lly-floor", action: "EXIT", predicate: { watch: "price", is: "below", value: 960 }, rationale: "The floor.", lastFiredAt: "2026-12-07T15:00:00.000Z" };

const FIRED = { id: "u_fired", thesisId: "t_lly", type: "TRIGGER_FIRED", triggerId: "lly-rd-day", timestamp: new Date("2026-12-07T14:35:00.000Z"), summary: "Review on Dec 7, 2026", fieldChanges: {}, runId: null };
const ANSWER = { id: "u_answer", thesisId: "t_lly", type: "REVIEWED", timestamp: new Date("2026-12-07T15:10:00.000Z"), summary: "Reviewed LLY", rationale: "The R&D day kept the case.", fieldChanges: {}, runId: "run_trigger" };
const book = (triggers: unknown[], updates: Row[] = [FIRED, ANSWER]) => {
  db = prismaDouble({ thesis: [thesisRow({ id: "t_lly", ticker: "LLY", status: "HOLDING", direction: "LONG", triggers } as Partial<Row>)], thesisUpdate: updates });
};
const written = () => (db.store.thesisUpdate as Array<{ id: string }>).filter((u) => u.id !== FIRED.id && u.id !== ANSWER.id && u.id !== "u_morning");
const stored = () => (db.store.thesis as Array<{ triggers: Array<{ id: string }> }>)[0].triggers.map((t) => t.id);

describe("LLY's spent R&D day at the Dec 7 close pass", () => {
  it("comes off with one Activity line; the next day and the floor (fired, but a close can find it false) stay", async () => {
    book([dec7, jan15, floor]);
    expect(await takeOffSpentDays({ thesisId: "t_lly", priceAtTime: 1041 })).toBe(1);
    expect(stored()).toEqual(["lly-jan-15", "lly-floor"]);
    const lines = (written() as unknown as Array<{ summary: string; triggerId: string }>).map((u) => [u.summary, u.triggerId]);
    expect(lines).toEqual([["Review on Dec 7, 2026 done, removed", "lly-rd-day"]]);
  });

  it("on Flag for Review, unanswered at the Dec 7 close, it stays for the morning run; answered, the Dec 8 close takes it off", async () => {
    book([dec7, jan15, floor], [FIRED]);
    expect(await takeOffSpentDays({ thesisId: "t_lly" })).toBe(0);
    expect(stored()).toEqual(["lly-rd-day", "lly-jan-15", "lly-floor"]);
    expect(written()).toEqual([]);
    // The Dec 8 morning run answers it.
    (db.store.thesisUpdate as Row[]).push({ ...ANSWER, id: "u_morning", timestamp: new Date("2026-12-08T15:05:00.000Z"), runId: "run_morning" });
    expect(await takeOffSpentDays({ thesisId: "t_lly" })).toBe(1);
    expect(stored()).toEqual(["lly-jan-15", "lly-floor"]);
  });

  it("a day that hasn't fired yet, or a stock with none, is left alone and writes nothing", async () => {
    const { lastFiredAt: _unfired, ...notYet } = dec7;
    book([notYet, jan15], []);
    expect(await takeOffSpentDays({ thesisId: "t_lly" })).toBe(0);
    expect(stored()).toEqual(["lly-rd-day", "lly-jan-15"]);
    expect(written()).toEqual([]);
  });
});
