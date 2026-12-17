/**
 * A case's facts as its run was sent them: read back by id from the request
 * the run kept (a run before ER-189 sent its facts as named parts of its
 * first message), and sent again as the replies of the up-front calls that
 * read them today, while the instructions and the message stay today's.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { composeAgentRequest } from "@/lib/agent/engine/engine";
import { answered } from "@/lib/agent/engine/calls";
import { MORNING_RUN } from "@/lib/agent/engine/agents/morning-run";
import { factsSentFirst, type RequestRecord } from "@/lib/agent/run-requests";
import type { BuiltRequest, SentPartManifest } from "@/lib/agent/engine/types";
import { withDayFacts } from "./day-facts";

const NOW = new Date("2026-11-20T15:00:00Z");
const INPUT = { now: NOW, environment: "LIVE" as const };

/** A first message as a run before ER-189 sent it: the date line, its facts as named parts, then its message. */
function oldRecord(day: string, body: "chat" | "responses" | "anthropic", opts: { digest?: boolean } = {}): RequestRecord {
  const pieces: Array<[string, string, SentPartManifest["kind"]]> = [
    ["line", `Fri, Nov 20, 2026, the LIVE account.`, "line"],
    ["market_numbers", `## Market and portfolio\n\nS&P 500 on ${day}`, "context"],
    ...(opts.digest === false ? [] : [["market_digest", `The digest of ${day}`, "context"] as [string, string, SentPartManifest["kind"]]]),
    ["the_book", `Our stocks on ${day}`, "context"],
    ["message", "Your morning run.", "message"],
  ];
  const message = pieces.map(([, text]) => text).join("\n\n");
  const parts: SentPartManifest[] = pieces.map(([id, text, kind], i) => ({ id, title: id, kind, where: "message", source: "test", chars: text.length, sep: i === 0 ? "" : "\n\n" }));
  const request =
    body === "chat" ? { messages: [{ role: "system", content: "Rules." }, { role: "user", content: message }] }
    : body === "responses" ? { input: [{ role: "developer", content: "Rules." }, { role: "user", content: [{ type: "input_text", text: message }] }] }
    : { system: "Rules.", messages: [{ role: "user", content: [{ type: "text", text: message }] }] };
  return { v: 1, call: "Main", source: "test", model: "m", startedAt: "", endedAt: "", requests: [request], parts };
}

/** Today's morning request, each up-front call answered with today's text. */
const today = (): BuiltRequest =>
  composeAgentRequest(MORNING_RUN, { ...INPUT, message: "Your morning run." }, {
    calls: answered(MORNING_RUN, { analystId: "a1" }, { get_market_context: "S&P 500 today", get_writeups: "The digest of today", get_stocks: ["Our stocks today", "In a situation today", "Reports today"] }),
  });
const replyOf = (r: BuiltRequest, tool: string, n = 0) => r.calls?.filter((c) => c.tool === tool)[n]?.output;

describe("the facts a run was sent, read back by id", () => {
  it.each(["chat", "responses", "anthropic"] as const)("on a %s body, each fact word for word, the group's heading off", (body) => {
    expect(factsSentFirst(oldRecord("Nov 20", body))).toEqual({ market_numbers: "S&P 500 on Nov 20", market_digest: "The digest of Nov 20", the_book: "Our stocks on Nov 20" });
  });

  it("a record saved before its parts were named has none", () => {
    expect(factsSentFirst({ ...oldRecord("Nov 20", "chat"), parts: undefined })).toBeNull();
  });
});

describe("a replay with the day's facts", () => {
  const sent = factsSentFirst(oldRecord("Nov 20", "chat"))!;

  it("answers each up-front call the day had a fact for with that fact, and keeps today's instructions and message", () => {
    const now = today();
    const r = withDayFacts(now, MORNING_RUN, INPUT, sent);
    expect(replyOf(r.request, "get_market_context")).toBe("S&P 500 on Nov 20");
    expect(replyOf(r.request, "get_writeups")).toBe("The digest of Nov 20");
    // The book was the first get_stocks read.
    expect(replyOf(r.request, "get_stocks")).toBe("Our stocks on Nov 20");
    expect(replyOf(r.request, "get_stocks", 1)).toBe("In a situation today");
    expect(r.request.instructions).toBe(now.instructions);
    expect(r.request.message).toBe(now.message);
  });

  it("a fact the day's run wasn't sent is today's, and named", () => {
    const r = withDayFacts(today(), MORNING_RUN, INPUT, factsSentFirst(oldRecord("Nov 20", "chat", { digest: false }))!);
    expect(replyOf(r.request, "get_writeups")).toBe("The digest of today");
    expect(r.today).toContain("get_writeups");
    expect(r.day).toEqual(expect.arrayContaining(["get_market_context", "get_stocks"]));
  });
});
