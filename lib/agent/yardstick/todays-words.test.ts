/**
 * todays-words.test.ts — the saved cases' recorded turns reach the model in
 * today's words (gap g-case-recorded-turns): no call to a tool that is gone,
 * no situation the catalog no longer has. Read on the committed cases.
 */
import { readFileSync, readdirSync } from "fs";
import type { ModelMessage } from "ai";
import { SITUATIONS } from "@/lib/agent/situations";
import { inTodaysWords } from "@/lib/agent/yardstick/todays-words";

type Part = { type: string; toolName?: string; toolCallId?: string; input?: Record<string, unknown>; output?: { value?: { data?: { theses?: Array<{ situations?: string[] }> } } } };

const CASES = readdirSync("scripts/hero-cases").filter((f) => f.endsWith(".json") && f !== "account-grades.json").map((f) => f.slice(0, -5));
const messagesOf = (name: string) => (JSON.parse(readFileSync(`scripts/hero-cases/${name}.json`, "utf8")) as { messages?: ModelMessage[] }).messages ?? [];
const partsOf = (ms: ModelMessage[]) => ms.flatMap((m) => (Array.isArray(m.content) ? (m.content as Part[]) : []));

describe("a saved case's recorded turns, in today's words", () => {
  it.each(CASES)("%s calls no tool that is gone and names no situation that is gone", (name) => {
    const parts = partsOf(inTodaysWords(messagesOf(name)));
    expect(parts.filter((p) => p.toolName === "update_thesis")).toEqual([]);
    for (const p of parts.filter((x) => x.type === "tool-result" && x.toolName === "get_theses")) {
      for (const row of p.output?.value?.data?.theses ?? []) for (const s of row.situations ?? []) expect(Object.keys(SITUATIONS)).toContain(s);
    }
  });

  it("reads a recorded update_thesis as the note it carried, its result kept, every call still answered", () => {
    const before = partsOf(messagesOf("pbh-two-flags"));
    const after = partsOf(inTodaysWords(messagesOf("pbh-two-flags")));
    const old = before.filter((p) => p.type === "tool-call" && p.toolName === "update_thesis");
    expect(old.length).toBeGreaterThan(0);
    for (const call of old) {
      const now = after.find((p) => p.type === "tool-call" && p.toolCallId === call.toolCallId)!;
      expect(now.toolName).toBe("write_note");
      expect(now.input).toEqual({ thesis_id: call.input!.thesis_id, note: call.input!.rationale });
      const result = after.find((p) => p.type === "tool-result" && p.toolCallId === call.toolCallId)!;
      expect(result.toolName).toBe("write_note");
      expect(result.output).toEqual(before.find((p) => p.type === "tool-result" && p.toolCallId === call.toolCallId)!.output);
    }
    // Every other call and result is as recorded (a read's rows lose only their retired situations, below).
    const rest = (ps: Part[]) => ps.filter((p) => p.toolName !== "write_note" && p.toolName !== "update_thesis" && p.toolName !== "get_theses");
    expect(after.length).toBe(before.length);
    expect(rest(after)).toEqual(rest(before));
  });

  it("leaves out a retired situation and keeps today's on EME's recorded row", () => {
    const rowsOf = (ms: ModelMessage[]) => partsOf(ms).filter((p) => p.type === "tool-result" && p.toolName === "get_theses").flatMap((p) => p.output?.value?.data?.theses ?? []);
    const before = rowsOf(messagesOf("eme-arm")).flatMap((r) => r.situations ?? []);
    expect(before).toContain("PLAN_PROBLEM");
    const after = rowsOf(inTodaysWords(messagesOf("eme-arm"))).flatMap((r) => r.situations ?? []);
    expect(after).toEqual(before.filter((s) => s in SITUATIONS));
    expect(after.length).toBeGreaterThan(0);
  });
});
