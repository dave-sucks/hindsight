/**
 * The digest's model is given the account (get_positions) (and, on a day the
 * Portfolio Manager ran, its write-up: digest-writer.evening.test.ts): no run
 * logs, no ids, no borrowing money. On Nov 11 it was given every run's id and
 * "status COMPLETE", every quiet review, two buy proposals listed as trades,
 * and the margin buying power, and it urged "more aggressive deployment".
 * Through writeDigestNarrative on the agent runner, with only OpenAI's
 * endpoint stood in for; stand-in
 * amounts (portfolio-snapshot-standin.ts).
 */
// No run: nothing is kept.
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

type Sent = { input: Array<{ role: string; content: string | Array<{ text: string }> }> };
const sent: Sent[] = [];
/** The nth item of the request's input as text: the instructions, then the first message (the Responses API, ER-132). */
const said = (body: Sent, n: number): string => {
  const c = body.input[n].content;
  return typeof c === "string" ? c : c.map((p) => p.text).join("");
};
let reply: () => Response = () =>
  new Response(JSON.stringify({ id: "r", object: "response", created_at: 1, model: "gpt-5.4", status: "completed", output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: "A digest.", annotations: [] }] }], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const realFetch = globalThis.fetch;
beforeAll(() => {
  process.env.OPENAI_API_KEY = "sk-test";
  globalThis.fetch = (async (_url: string, init?: RequestInit) => (sent.push(JSON.parse(String(init?.body))), reply())) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

import { writeDigestNarrative } from "./digest-writer";
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";

beforeEach(() => (sent.length = 0));

describe("what the digest's model is given", () => {
  it("is its instructions, its reads of the account, our holdings and the trades waiting, then the date line, exactly", async () => {
    await writeDigestNarrative(STANDIN_SNAPSHOT);
    expect(sent).toHaveLength(1);
    expect(sent[0].input.map((m) => m.role ?? (m as { type?: string }).type)).toEqual(["developer", "function_call", "function_call", "function_call", "function_call_output", "function_call_output", "function_call_output", "user"]);
    expect(sent[0].input.filter((m) => (m as { type?: string }).type === "function_call").map((m) => (m as { name?: string }).name)).toEqual(["get_positions", "get_stocks", "get_trades"]);
    // The account, our holdings and the trades waiting are its up-front calls (get_positions, get_trades: ER-189 PR E; get_stocks: PR F), then its first message.
    expect(said(sent[0], 7)).toBe("Wed, Nov 11, 2026, 8:00 PM ET, the PAPER account.");
  });

  it("the instructions ask for the day, the trades and each proposal in a short sentence, its reason left to its card, with no view of its own, and never for deploying cash", async () => {
    await writeDigestNarrative(STANDIN_SNAPSHOT);
    const system = said(sent[0], 0);
    expect(system).toContain("A proposal is not a trade until the owner approves it.");
    expect(system).toContain("Never name a new price level for a stock.");
    expect(system).toContain("Its reason is on the proposal, where the owner answers it: don't repeat it, and add no view of your own on whether to approve it.");
    expect(system).not.toContain("would you approve");
    expect(system).toContain("never suggest what to do with it");
    expect(system).not.toMatch(/buying power|idle cash|deploy|slots|thesis:|analyst:|run:/i);
  });

  it("when the model writes nothing, the digest is the snapshot's account lines", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    reply = () => new Response(JSON.stringify({ error: { message: "Bad request" } }), { status: 400, headers: { "content-type": "application/json" } });
    const out = await writeDigestNarrative(STANDIN_SNAPSHOT);
    expect(out.model).toBe("fallback");
    expect(out.narrative).toBe(
      "Value $80,000.00 · cash $40,000.00 (50.0% of the account)\n\nWed, Nov 11: +0.6% (+$500) · since the start: −20.0% (−$20,000) on $100,000 put in\n\n2 proposals are waiting for your approval.",
    );
  });
});
