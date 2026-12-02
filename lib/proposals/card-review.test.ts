/**
 * The card shows the analyst's newest review since it was proposed. Shaped on
 * NVDA's sale card (LIVE, proposed Nov 13 2026 at $162.26 before orders kept
 * their price; reviewed again through Dec 2 at $150.53) and IOT's (proposed
 * Nov 17 at $40.42).
 */
import { prismaDouble } from "@/lib/replay";

const PROPOSED = new Date("2026-11-13T14:50:00Z");
const ORDER = { id: "ord_nvda", createdAt: PROPOSED, proposedPrice: null };
const proposingRun = { id: "run_nov13", startedAt: new Date("2026-11-13T14:48:00Z") };
const laterRun = (day: string) => ({ id: `run_${day}`, startedAt: new Date(`2026-${day}T15:00:00Z`) });

const note = (id: string, run: { id: string; startedAt: Date }, at: string, price: number, rationale: string, tradeId: string | null = null) => ({
  id, thesisId: "th_nvda", type: "REVIEWED", runId: run.id, run, timestamp: new Date(at), priceAtTime: price, rationale, tradeId,
});

async function review(rows: unknown[], order: { id: string; createdAt: Date; proposedPrice: number | null } = ORDER) {
  const db = prismaDouble({ thesisUpdate: rows as Record<string, unknown>[] });
  let out!: Awaited<ReturnType<typeof import("./card-review").cardReview>>;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    out = await (await import("./card-review")).cardReview(order, "th_nvda");
  });
  jest.dontMock("@/lib/prisma");
  return out;
}

const proposing = note("u_proposed", proposingRun, "2026-11-13T14:51:00Z", 162.26, "Nvidia is down again today around $162; I proposed selling.", "ord_nvda");

describe("a waiting card's newest review", () => {
  it("is the newest note from a run that started after the card was made", async () => {
    const out = await review([
      proposing,
      note("u_nov20", laterRun("11-20"), "2026-11-20T15:04:00Z", 155.1, "Still weak."),
      note("u_dec2", laterRun("12-02"), "2026-12-02T15:04:00Z", 150.525, "Nvidia is down again near $150, and I am leaving the sale in front of you."),
    ]);
    expect(out.update).toEqual({ at: "2026-12-02T15:04:00.000Z", price: 150.525, note: "Nvidia is down again near $150, and I am leaving the sale in front of you." });
  });

  it("is none while only the run that proposed it has written", async () => {
    expect((await review([proposing])).update).toBeNull();
  });

  it("a card made before orders kept their price takes it from the note it was proposed with", async () => {
    expect((await review([proposing])).proposedPrice).toBe(162.26);
    expect((await review([proposing], { id: "ord_iot", createdAt: PROPOSED, proposedPrice: 40.42 })).proposedPrice).toBe(40.42);
  });
});
