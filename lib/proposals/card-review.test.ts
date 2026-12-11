/**
 * The card shows its own analyst's newest review since it was proposed. Shaped
 * on NVDA's sale card (LIVE, proposed Nov 13 2026 at $162.26 before orders kept
 * their price; reviewed again through Dec 2 at $150.53), IOT's (proposed Nov 17
 * at $40.42) and ABBV's buy (Dec 10: the Portfolio Manager's 10:30 note, from
 * an account run with no analyst, showed as the card's reason; ER-156).
 */
import { prismaDouble } from "@/lib/replay";

const PROPOSED = new Date("2026-11-13T14:50:00Z");
const ORDER = { id: "ord_nvda", createdAt: PROPOSED, proposedPrice: null };
const ANALYST = "an_tech_leaders";
const proposingRun = { id: "run_nov13", agentConfigId: ANALYST, startedAt: new Date("2026-11-13T14:48:00Z") };
const laterRun = (day: string, agentConfigId: string | null = ANALYST) => ({ id: `run_${day}_${agentConfigId ?? "account"}`, agentConfigId, startedAt: new Date(`2026-${day}T15:00:00Z`) });

const note = (id: string, run: { id: string; agentConfigId: string | null; startedAt: Date }, at: string, price: number, rationale: string, tradeId: string | null = null) => ({
  id, thesisId: "th_nvda", type: "REVIEWED", runId: run.id, run, timestamp: new Date(at), priceAtTime: price, rationale, tradeId,
});

async function review(rows: unknown[], order: { id: string; createdAt: Date; proposedPrice: number | null } = ORDER, analystId: string | null = ANALYST) {
  const db = prismaDouble({ thesisUpdate: rows as Record<string, unknown>[] });
  let out!: Awaited<ReturnType<typeof import("./card-review").cardReview>>;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    out = await (await import("./card-review")).cardReview(order, "th_nvda", analystId);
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

  it("is never another agent's note: the Portfolio Manager's or the look back's, or another analyst's", async () => {
    const own = note("u_dec2", laterRun("12-02"), "2026-12-02T15:04:00Z", 150.525, "Nvidia is down again near $150, and I am leaving the sale in front of you.");
    const out = await review([
      proposing,
      own,
      note("u_pm", laterRun("12-03", null), "2026-12-03T15:30:00Z", 149.8, "I would approve the waiting sale in Nvidia here."),
      note("u_other", laterRun("12-04", "an_pead"), "2026-12-04T15:30:00Z", 148.2, "Another analyst's read of Nvidia."),
    ]);
    expect(out.update?.note).toBe(own.rationale);
    // Only another agent's note since: the card keeps the reason it was proposed with.
    expect((await review([proposing, note("u_pm", laterRun("12-03", null), "2026-12-03T15:30:00Z", 149.8, "I would approve it.")])).update).toBeNull();
  });

  it("is none on a thesis with no analyst", async () => {
    expect((await review([proposing, note("u_dec2", laterRun("12-02"), "2026-12-02T15:04:00Z", 150.525, "Still weak.")], ORDER, null)).update).toBeNull();
  });

  it("is none while only the run that proposed it has written", async () => {
    expect((await review([proposing])).update).toBeNull();
  });

  it("a card made before orders kept their price takes it from the note it was proposed with", async () => {
    expect((await review([proposing])).proposedPrice).toBe(162.26);
    expect((await review([proposing], { id: "ord_iot", createdAt: PROPOSED, proposedPrice: 40.42 })).proposedPrice).toBe(40.42);
  });
});
