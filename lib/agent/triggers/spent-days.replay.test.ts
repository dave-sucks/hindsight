/**
 * A spent named day comes off at the close pass after it fired, like a filled order, with one Activity line
 * (review of g-look-on-a-day). LLY: "Review on Dec 7, 2026" fired at 9:35 on Dec 7; the 4:20 close pass takes it off
 * and leaves its "Review on Jan 15, 2027" and its floor.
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

const book = (triggers: unknown[]) => {
  db = prismaDouble({ thesis: [thesisRow({ id: "t_lly", ticker: "LLY", status: "HOLDING", direction: "LONG", triggers } as Partial<Row>)], thesisUpdate: [] });
};
const stored = () => (db.store.thesis as Array<{ triggers: Array<{ id: string }> }>)[0].triggers.map((t) => t.id);

describe("LLY's spent R&D day at the Dec 7 close pass", () => {
  it("comes off with one Activity line; the next day and the floor (fired, but a close can find it false) stay", async () => {
    book([dec7, jan15, floor]);
    expect(await takeOffSpentDays({ thesisId: "t_lly", priceAtTime: 1041 })).toBe(1);
    expect(stored()).toEqual(["lly-jan-15", "lly-floor"]);
    const lines = (db.store.thesisUpdate as Array<{ summary: string; triggerId: string }>).map((u) => [u.summary, u.triggerId]);
    expect(lines).toEqual([["Review on Dec 7, 2026 done, removed", "lly-rd-day"]]);
  });

  it("a day that hasn't fired yet, or a stock with none, is left alone and writes nothing", async () => {
    book([{ ...dec7, lastFiredAt: null }, jan15]);
    expect(await takeOffSpentDays({ thesisId: "t_lly" })).toBe(0);
    expect(stored()).toEqual(["lly-rd-day", "lly-jan-15"]);
    expect(db.store.thesisUpdate).toEqual([]);
  });
});
