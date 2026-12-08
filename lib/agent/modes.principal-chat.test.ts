/**
 * modes.principal-chat.test.ts — the chat reads the filing on a dated-event
 * name, and every tool it is pointed at is one it can actually call
 * (DAV-302).
 *
 * The session that raised this, 2026-09-22 01:47–01:51, reviewing MIRM,
 * CYTK, BMRN, AGIO and PRAX — five biotechs whose theses are entirely
 * regulatory, one of them four days from a PDUFA:
 *
 *   get_theses [MIRM, CYTK, BMRN]  ·  get_stock_data ×3
 *   web_search "…FOP FDA PDUFA September 26 2026 approval status"
 *   web_search "…CANOPY-HCH-3 Phase 3 results"
 *   get_theses [AGIO, PRAX]        ·  get_stock_data ×2
 *
 * Nine calls, no filing. It was not the model being lazy: the prompt routed
 * `get_sec_filings` off "who took a stake this month" and off the approval
 * queue, and nothing told a review of a catalyst name to read the 8-K.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MODES } from "./modes";
import { buildPrincipalSystemPrompt } from "./system-prompts/chat";

const PRINCIPAL_SYSTEM_PROMPT = buildPrincipalSystemPrompt({ scopedAnalyst: null });

const ALLOWLIST = new Set(MODES["principal"].toolAllowlist ?? []);

describe("a dated-event name is reviewed against what the company filed", () => {
  it("the depth bar routes a review to get_sec_filings", () => {
    expect(PRINCIPAL_SYSTEM_PROMPT).toContain("(`get_sec_filings`)");
    expect(PRINCIPAL_SYSTEM_PROMPT).toContain(
      "read what the company actually filed before you conclude",
    );
  });

  it("it names the events that count, not just 'a catalyst'", () => {
    for (const event of [
      "FDA decision",
      "trial readout",
      "deal close",
      "court date",
      "guidance change",
    ]) {
      expect(PRINCIPAL_SYSTEM_PROMPT).toContain(event);
    }
  });

  it("it says why the filing beats the write-up", () => {
    expect(PRINCIPAL_SYSTEM_PROMPT).toContain("The 8-K is the primary record");
  });
});

// The QB's standing check, as a test: a prompt that names a tool the mode
// cannot call is worse than saying nothing — the model reaches for it, the
// call is dropped, and the run looks like it researched something it didn't.
// `get_insider_activity` is NOT on this allowlist, which is why the routing
// line above does not mention it.
describe("every tool the chat prompt names is one it can call", () => {
  /** Snake_case identifiers the prompt names as a tool, in backticks: a call's format is its tool's to say (expert review F1-34). */
  const namedTools = [
    ...new Set([...PRINCIPAL_SYSTEM_PROMPT.matchAll(/`(\w+_\w+)`/g)].map((m) => m[1])),
  ];

  it("routes to tools that exist", () => {
    for (const t of ["get_sec_filings", "get_stock_data", "get_theses", "screen_stocks"]) {
      expect(ALLOWLIST.has(t)).toBe(true);
    }
    expect(namedTools.length).toBeGreaterThanOrEqual(5);
  });

  it("names no tool that is off the allowlist", () => {
    expect(namedTools.filter((n) => !ALLOWLIST.has(n))).toEqual([]);
  });

  // The ticket listed get_insider_activity among the tools the session
  // failed to call. It is not on this allowlist, so the routing line
  // deliberately does not mention it — pointing at a tool the mode cannot
  // call is worse than saying nothing: the model reaches for it, the call is
  // dropped, and the run looks like it researched something it did not.
  it("get_insider_activity is not on the chat's allowlist, and the prompt does not promise it", () => {
    expect(ALLOWLIST.has("get_insider_activity")).toBe(false);
    expect(PRINCIPAL_SYSTEM_PROMPT).not.toContain("get_insider_activity");
  });
});

describe("a dispatch is not a result (2026-09-24: five sent, three dead, the chat had moved on)", () => {
  it("the chat is told to check each child before reporting a batch, with the writer's reason", () => {
    expect(PRINCIPAL_SYSTEM_PROMPT).toContain("A dispatch is not a result.");
    expect(PRINCIPAL_SYSTEM_PROMPT).toContain("check each one (`wait_for_thesis_refresh`) and report each by name");
    // How to check without waiting is the tool's own field (expert review F1-34).
    expect(PRINCIPAL_SYSTEM_PROMPT).not.toMatch(/timeout_seconds|child_run_id/);
    expect(readFileSync(join(process.cwd(), "lib/agent/tools/wait-for-thesis-refresh.ts"), "utf8")).toContain("0 checks now and returns.");
    expect(PRINCIPAL_SYSTEM_PROMPT).not.toContain("your job is done in one sentence");
  });
});

