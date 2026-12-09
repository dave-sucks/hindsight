/**
 * Every sale retires the stock as SOLD; the next morning run's Just sold look
 * decides whether it is watched again (lib/agent/sold-review.ts). Code never
 * puts a sold stock back on watch itself.
 *
 * Two production sales that code put straight back on watch before (read-only):
 *   - SRRK, 2026-09-14: labelled TARGET, sold once the FDA decision it was bought for had come;
 *   - MU, 2026-10-14: a give-back sale (STOP) whose analyst said the case still held.
 * Through closeThesisForPosition, as every fill path calls it, each now retires
 * as SOLD, and the next morning's read raises Just sold for it.
 */
import { prismaDouble, thesisRow, REPLAY_ANALYST_ID } from "@/lib/replay";
import { soldReview } from "@/lib/agent/sold-review";

const SALES = [
  {
    id: "cmso3n52i000f04l5yfx9hx3o",
    ticker: "SRRK",
    closeReason: "TARGET",
    rationale: "I'm exiting SRRK because the catalyst we owned has already happened: the FDA approved apitegromab on September 11.",
  },
  {
    id: "cmrp6chyu000h04l5roqq5ha1",
    ticker: "MU",
    closeReason: "STOP",
    rationale: "Selling Micron at $939.33. The give-back sale is still live: the trigger line is $960.66 and MU is now $939.33.",
  },
];

describe("every sale retires the stock; the Just sold look decides what comes next", () => {
  for (const sale of SALES) {
    it(`${sale.ticker}: a ${sale.closeReason} sale retires as SOLD and is Just sold the next morning`, async () => {
      const floor = { id: "floor", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 100 }, rationale: "Floor." };
      const db = prismaDouble({ thesis: [thesisRow({ id: sale.id, ticker: sale.ticker, direction: "LONG", status: "HOLDING", triggers: [floor], analystId: REPLAY_ANALYST_ID })] });
      await jest.isolateModulesAsync(async () => {
        jest.doMock("@/lib/prisma", () => ({ prisma: db }));
        const { closeThesisForPosition } = await import("@/lib/proposals/thesis-flips");
        await closeThesisForPosition({ analystId: REPLAY_ANALYST_ID, ticker: sale.ticker, positionId: `p_${sale.ticker}`, closeReason: sale.closeReason, rationale: sale.rationale });
      });

      const row = (db.store.thesis as Array<Record<string, unknown>>)[0];
      expect(row).toMatchObject({ status: "RETIRED", retiredReason: "SOLD", closeReason: sale.closeReason });
      // Its triggers are left as they were: watch_again takes the sale lines off if the review watches it again.
      expect(row.triggers).toEqual([floor]);
      const closed = (db.store.thesisUpdate ?? []).filter((u) => u.type === "CLOSED");
      expect(closed).toEqual([expect.objectContaining({ fieldChanges: expect.objectContaining({ status: { from: "HOLDING", to: "RETIRED" } }) })]);

      const closedAt = row.closedAt as Date;
      const review = soldReview({
        ticker: sale.ticker,
        status: String(row.status),
        retiredReason: String(row.retiredReason),
        closedAt,
        closeReason: sale.closeReason,
        exitPrice: null,
        realizedPnl: null,
        realizedPnlPct: null,
        catalystDate: null,
        answered: false,
        now: new Date(closedAt.getTime() + 86_400_000),
      });
      expect(review?.daysAgo).toBe(1);
      expect(review?.text).toMatch(sale.closeReason === "STOP" ? /; its floor sold it\.$/ : /; a sale trigger took the profit\.$/);
    });
  }
});
