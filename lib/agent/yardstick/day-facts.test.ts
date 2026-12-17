/**
 * A case's facts as its run was sent them: read back by id from the request
 * the run kept, and sent again in place of the facts written when the case
 * is replayed, while the instructions, the message and the playbooks' rules
 * stay today's.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { composeAgentRequest } from "@/lib/agent/engine/engine";
import { answered } from "@/lib/agent/engine/calls";
import { MORNING_RUN } from "@/lib/agent/engine/agents/morning-run";
import { TRIGGER_RUN } from "@/lib/agent/engine/agents/trigger-run";
import { factsSentFirst, type RequestRecord } from "@/lib/agent/run-requests";
import type { BuiltRequest } from "@/lib/agent/engine/types";
import { withDayFacts } from "./day-facts";
import { otherAnalystsText } from "@/lib/agent/context/other-analysts";

const NOW = new Date("2026-11-20T15:00:00Z");
const INPUT = { now: NOW, environment: "LIVE" as const };
/** The other analysts in the book, as the analyst-subject loader writes them. */
const OTHERS = otherAnalystsText([{ id: "tech_leaders", name: "Tech Leaders", description: "Leaders in software and chips." }]);

/** The morning run's request on one day, from its texts. */
function morning(day: string, opts: { week?: boolean; rules?: string; message?: string } = {}): BuiltRequest {
  return composeAgentRequest(MORNING_RUN, { ...INPUT, message: opts.message ?? "Your morning run." }, {
    calls: answered(MORNING_RUN, {}, { get_market_context: `S&P 500 on ${day}`, get_writeups: `The digest of ${day}` }),
    pieces: [{ id: "portfolio_snapshot", text: `The account on ${day}` }],
    context: { the_analyst: "The analyst.", analyst_room: null, the_book: `Our stocks on ${day}`, this_week: opts.week === false ? null : `The week of ${day}`, playbooks: opts.rules ?? "The rules.", other_analysts: OTHERS },
  });
}

/** A request record as a run keeps it, on each body the agents send. */
function recordOf(b: BuiltRequest, body: "chat" | "responses" | "anthropic"): RequestRecord {
  const request =
    body === "chat" ? { messages: [{ role: "system", content: b.instructions }, { role: "user", content: b.message }] }
    : body === "responses" ? { input: [{ role: "developer", content: b.instructions }, { role: "user", content: [{ type: "input_text", text: b.message }] }] }
    : { system: b.instructions, messages: [{ role: "user", content: [{ type: "text", text: b.message }] }] };
  return { v: 1, call: "Main", source: "test", model: "m", startedAt: "", endedAt: "", requests: [request], parts: b.parts };
}

describe("the facts a run was sent, read back by id", () => {
  it.each(["chat", "responses", "anthropic"] as const)("on a %s body, each fact word for word, the group's heading off", (body) => {
    expect(factsSentFirst(recordOf(morning("Nov 20"), body))).toEqual({
      portfolio: "The account on Nov 20",
      the_book: "Our stocks on Nov 20",
      this_week: "The week of Nov 20",
      playbooks: "The rules.",
      other_analysts: OTHERS,
    });
  });

  it("a record saved before its parts were named has none", () => {
    expect(factsSentFirst({ ...recordOf(morning("Nov 20"), "chat"), parts: undefined })).toBeNull();
  });
});

describe("a replay with the day's facts", () => {
  const sent = factsSentFirst(recordOf(morning("Nov 20"), "chat"))!;

  it("sends the day's first message word for word when nothing else changed", () => {
    const r = withDayFacts(morning("Dec 4"), MORNING_RUN, INPUT, sent);
    expect(r.request.message).toBe(morning("Nov 20").message);
    expect(r.request.parts).toEqual(morning("Nov 20").parts);
    expect(r.day).toEqual(["portfolio", "the_book", "this_week", "other_analysts"]);
    expect(r.today).toEqual([]);
  });

  it("keeps today's instructions, message and playbooks' index", () => {
    const today = morning("Dec 4", { rules: "Today's rules.", message: "Today's ask." });
    const r = withDayFacts(today, MORNING_RUN, INPUT, sent);
    expect(r.request.instructions).toBe(today.instructions);
    expect(r.request.message).toContain("Today's rules.");
    expect(r.request.message).toContain("Today's ask.");
    expect(r.request.message).toContain("The account on Nov 20");
    expect(r.request.message).not.toContain("Dec 4");
    // A run kept before the market and its digest were up-front calls: its parts are the calls' replies.
    const kept = withDayFacts(today, MORNING_RUN, INPUT, { ...sent, market_numbers: "S&P 500 on Nov 20", market_digest: "The digest of Nov 20" });
    expect(kept.request.calls?.map((c) => c.output)).toEqual(["S&P 500 on Nov 20", "The digest of Nov 20"]);
    expect(r.request.calls?.map((c) => c.output)).toEqual(["S&P 500 on Dec 4", "The digest of Dec 4"]);
  });

  it("a fact the day's run wasn't sent is today's, and named", () => {
    const daySent = factsSentFirst(recordOf(morning("Nov 20", { week: false }), "chat"))!;
    const r = withDayFacts(morning("Dec 4"), MORNING_RUN, INPUT, daySent);
    expect(r.request.message).toContain("The week of Dec 4");
    expect(r.request.message.match(/## Market and portfolio/g)).toHaveLength(1);
    expect(r.today).toEqual(["this_week"]);
  });

  it("a trigger run's stock and its data are the day's", () => {
    const fire = (day: string) => composeAgentRequest(TRIGGER_RUN, { ...INPUT, message: "A trigger fired." }, {
      calls: answered(TRIGGER_RUN, {}, { get_market_context: `S&P 500 on ${day}` }),
      context: { the_analyst: "The analyst.", analyst_room: null, the_playbook: "Its playbook.", playbooks: "Its playbooks.", situations: null, the_stock_row: `## $MU, its row on ${day}`, stock_data: `## $MU's data on ${day}`, other_analysts: OTHERS },
    });
    const r = withDayFacts(fire("Dec 4"), TRIGGER_RUN, INPUT, factsSentFirst(recordOf(fire("Nov 20"), "responses"))!);
    expect(r.request.message).toBe(fire("Nov 20").message);
    expect(r.day).toEqual(["the_stock_row", "stock_data", "other_analysts"]);
  });
});
