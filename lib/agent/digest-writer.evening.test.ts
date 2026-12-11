/**
 * The evening of Mon, Nov 23, 2026 on the live book: three sales were waiting
 * (NVDA, PLTR, IOT) and the Portfolio Manager had run at 3:25 PM. The evening
 * summary used to be given the snapshot alone and told to say whether it
 * would approve each proposal, "from what the snapshot shows". Now it is
 * given each proposal's saved reason (the snapshot's, as before) and that
 * day's Portfolio Manager write-up, is asked for no view of its own, and may
 * search the web (OpenAI's own search, ER-132). The tickers, the reasons and the write-up's words are that
 * evening's; the amounts are stand-ins (the repo is public). Through
 * writeDigestNarrative on the agent runner; the database and OpenAI's
 * endpoint are stood in for.
 */
let writeup: { message: string; createdAt: Date } | null = null;
const asked: unknown[] = [];
// The Portfolio Manager's write-up (lib/agent/writeups.ts): the newest's id and mode first, then its text.
jest.mock("@/lib/prisma", () => ({
  prisma: {
    runEvent: {
      findMany: async (q: { where: { id?: unknown } }) =>
        q.where.id
          ? writeup ? [{ runId: "run_pm", title: "Portfolio Manager write-up", message: writeup.message, createdAt: writeup.createdAt, run: { mode: "PORTFOLIO_MANAGER" } }] : []
          : (asked.push(q), writeup ? [{ id: "w_pm", run: { mode: "PORTFOLIO_MANAGER" } }] : []),
    },
  },
}));
type Sent = { input: Array<{ role: string; content: string | Array<{ text: string }> }>; tools?: Array<{ type: string }> };
const sent: Sent[] = [];
/** The nth item of the request's input as text: the instructions, then the first message (the Responses API, ER-132). */
const said = (body: Sent, n: number): string => {
  const c = body.input[n].content;
  return typeof c === "string" ? c : c.map((p) => p.text).join("");
};
let replies: string[] = [];
const realFetch = globalThis.fetch;
beforeAll(() => {
  process.env.OPENAI_API_KEY = "sk-test";
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ id: "r", object: "response", created_at: 1, model: "gpt-5.4", status: "completed", output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: (replies.shift() ?? "A digest."), annotations: [] }] }], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

import { writeDigestNarrative } from "./digest-writer";
import { buildSnapshot } from "@/lib/portfolio/snapshot";

const NVDA_REASON = "Nvidia is down again today around $162, and I proposed selling your shares. This is still company trouble, not just a weak chip group.";
const PLTR_REASON = "Palantir is down about 3% today to roughly $166, and I would hold rather than approve the sale that is waiting for you.";
const IOT_REASON = "Samsara is slipping again to about $40.6, and I agree with the sale that is waiting for you.";
const EVENING = buildSnapshot({
  day: "2026-11-23",
  live: false,
  at: "2026-11-24T01:00:00.000Z",
  cash: 40_000,
  contributed: 100_000,
  holdings: [
    { ticker: "IOT", shares: 100, avgCost: 42, price: 38, prevClose: 37, analyst: "PEAD Specialist" },
    { ticker: "PLTR", shares: 20, avgCost: 190, price: 160, prevClose: 144, analyst: "Secular Compounder" },
    { ticker: "NVDA", shares: 10, avgCost: 218, price: 165, prevClose: 125, analyst: "PEAD Specialist" },
  ],
  trades: [],
  waiting: [
    { side: "SELL", ticker: "NVDA", shares: 10, firstProposed: "2026-09-14T14:40:00.000Z", times: 30, note: NVDA_REASON, analyst: "PEAD Specialist" },
    { side: "SELL", ticker: "PLTR", shares: 20, firstProposed: "2026-10-23T14:40:00.000Z", times: 16, note: PLTR_REASON, analyst: "Secular Compounder" },
    { side: "SELL", ticker: "IOT", shares: 100, firstProposed: "2026-10-16T14:40:00.000Z", times: 17, note: IOT_REASON, analyst: "PEAD Specialist" },
  ],
});
const WRITEUP =
  "### The ranking\nCRWD first, even after today’s drop, because the quarter itself was very strong.\n\nCEG next, because the business evidence is still clearly moving the right way.\n\n### What I did\nNothing.\n\nI did not repeat any sale that is already waiting for you in NVDA, PLTR, or IOT.";
const BOOK = { userId: "user_owner", accountId: "account_live", environment: "LIVE" } as const;

beforeEach(() => {
  sent.length = 0;
  asked.length = 0;
  replies = [];
  writeup = { message: WRITEUP, createdAt: new Date("2026-11-23T20:25:44.000Z") };
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("the evening summary on Mon, Nov 23", () => {
  it("is sent each waiting sale with its saved reason's first sentence, then the Portfolio Manager's write-up from that day, for the live book", async () => {
    await writeDigestNarrative(EVENING, null, BOOK);
    const message = said(sent[0], 1);
    expect(message.startsWith("Mon, Nov 23, 2026, 8:00 PM ET, the LIVE account.\n\n## Market and portfolio\n\n### Portfolio snapshot\n")).toBe(true);
    expect(message).toContain(`- NVDA: sell 10 sh; proposed 30 times since Mon, Sep 14 · PEAD Specialist. Its reason: "${NVDA_REASON.slice(0, NVDA_REASON.indexOf(". ") + 1)}"`);
    // The portfolio says a waiting trade's reason by its first sentence (docs/plans/TOOLS.md, PR 2); the stock in full has it whole.
    expect(message).not.toContain("This is still company trouble");
    expect(message).toContain(`- PLTR: sell 20 sh; proposed 16 times since Fri, Oct 23 · Secular Compounder. Its reason: "${PLTR_REASON}"`);
    expect(message).toContain(`- IOT: sell 100 sh; proposed 17 times since Fri, Oct 16 · PEAD Specialist. Its reason: "${IOT_REASON}"`);
    expect(message.endsWith(`\n\n## What the Portfolio Manager wrote today\n${WRITEUP}`)).toBe(true);
    // The write-up is the live book's: the paper book had its own that afternoon.
    expect(asked).toEqual([expect.objectContaining({ where: { type: "writeup", createdAt: { lte: new Date("2026-11-24T01:00:00.000Z") }, run: { accountId: "account_live", environment: "LIVE", mode: { in: ["PORTFOLIO_MANAGER"] } } } })]);
  });

  it("is asked for each proposal's reason and no view of its own, and what the Portfolio Manager did", async () => {
    await writeDigestNarrative(EVENING, null, BOOK);
    const system = said(sent[0], 0);
    expect(system).toContain("For each: what it would do, and the reason it was proposed, as the snapshot gives it. Add no view of your own on whether to approve it.");
    expect(system).not.toMatch(/would you approve|your own view, in plain words/);
    expect(system).toContain("On a day the Portfolio Manager wrote, you are also given what it wrote.");
    expect(system).toContain("When you are given what the Portfolio Manager wrote today: what it did and the top of its ranking, in a sentence or two.");
    // No rule about a write-up it is not sent (expert review F1-33).
    expect(system).not.toMatch(/An older one|say nothing of the Portfolio Manager/);
    expect(system).toContain("never suggest what to do with it");
    expect(sent[0].tools).toEqual([{ type: "web_search" }]);
  });

  it("on an evening the Portfolio Manager didn't run, it is sent nothing of it: an older write-up the owner has read is left out, not sent with a rule to ignore it (expert review F1-33)", async () => {
    // Its last was Thursday's, Nov 19.
    writeup = { message: WRITEUP, createdAt: new Date("2026-11-19T15:34:00.000Z") };
    await writeDigestNarrative(EVENING, null, BOOK);
    const message = said(sent[0], 1);
    expect(message).not.toMatch(/Portfolio Manager/);
    expect(message).not.toContain(WRITEUP);
    expect(message.trimEnd().endsWith(`Its reason: "${IOT_REASON}"`)).toBe(true);
  });

  it("a write-up from later that night is not this run's: the read asks for one written before the run", async () => {
    await writeDigestNarrative(EVENING, null, BOOK);
    expect(asked[0]).toMatchObject({ where: { createdAt: { lte: expect.any(Date) } } });
  });

  it("searches with OpenAI's own search, inside its one request, and the summary is its reply", async () => {
    replies = ["NVDA jumped after Jensen Huang returned as CEO."];
    const out = await writeDigestNarrative(EVENING, null, BOOK);
    expect(sent).toHaveLength(1);
    expect(sent[0].tools).toEqual([{ type: "web_search" }]);
    expect(out).toMatchObject({ narrative: "NVDA jumped after Jensen Huang returned as CEO.", model: "gpt-5.4" });
  });
});
