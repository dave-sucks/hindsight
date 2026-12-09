/**
 * A reviewed change says why on the stock's Activity line (expert review 1.8).
 *
 * Bringing PRAX's watch onto the new Before an event playbook changes its buy,
 * adds a review the day after the decision and takes its old lines off, each
 * through the owner's own trigger edit. Bare, those lines read as the owner
 * clicking; with the review's reason after them, the owner and the look-back
 * read why. A click in the dialog is logged as it always was.
 */
import { prismaDouble, thesisRow, REPLAY_ACCOUNT_ID, REPLAY_USER_ID } from "@/lib/replay";

const buy = {
  id: "prax-buy",
  predicate: { match: "all", conditions: [{ watch: "price", is: "above", value: 351.64 }, { watch: "from_date", is: "before", value: 70, variable: "event" }] },
  action: "ENTER",
  rationale: "A close above the base.",
  source: "AGENT",
};
const ctx = { accountId: REPLAY_ACCOUNT_ID, actorUserId: REPLAY_USER_ID };

async function withPrax(edit: (mod: typeof import("./thesis-edit")) => Promise<unknown>) {
  const db = prismaDouble({
    thesis: [thesisRow({ id: "prax", ticker: "PRAX", status: "WATCHING", horizon: "CATALYST", catalystDate: new Date("2026-12-27T05:00:00Z"), triggers: [buy] })],
  });
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/actions/finnhub.actions", () => ({ getStockQuote: jest.fn(async () => ({ c: 340, t: Math.floor(Date.now() / 1000) })) }));
    await edit(await import("./thesis-edit"));
  });
  return (db.store.thesisUpdate as Array<{ summary: string }>).at(-1)!.summary;
}

const nearEnd = { match: "all", conditions: [{ watch: "price", is: "above", value: 351.64 }, { watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 21 } }] } as never;
const dayAfter = { watch: "from_date", is: "after", value: 1, variable: "event" } as never;

describe("the owner's trigger add and change — a reviewed change says why", () => {
  it("a change carries its reason after the line", async () => {
    const summary = await withPrax((m) => m.applyTriggerReplace("prax", "prax-buy", { action: "ENTER", predicate: nearEnd, rationale: buy.rationale }, ctx, "Expert review 1.8: the buy stops 21 days before the decision."));
    expect(summary).toBe("You changed a trigger on PRAX: Buy if above $351.64 and within 70 to 21 days before the event date. Expert review 1.8: the buy stops 21 days before the decision.");
  });

  it("an add carries its reason after the line", async () => {
    const summary = await withPrax((m) => m.applyTriggerAdd("prax", { action: "REVIEW", predicate: dayAfter, rationale: "The decision is out." }, ctx, "Expert review 1.8: the playbook's look the day after the decision."));
    expect(summary).toBe("You added a trigger on PRAX: Review 1 day after the event date. Expert review 1.8: the playbook's look the day after the decision.");
  });

  it("a click in the dialog is logged as it always was", async () => {
    const summary = await withPrax((m) => m.applyTriggerAdd("prax", { action: "REVIEW", predicate: dayAfter }, ctx));
    expect(summary).toBe("You added a trigger on PRAX: Review 1 day after the event date");
  });
});
