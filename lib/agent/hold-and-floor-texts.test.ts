/**
 * hold-and-floor-texts.test.ts — what the trigger run and edit_triggers say
 * about a stock we hold matches what the save does.
 *
 * - The trigger run was told to retire a dead thesis with change_status
 *   INVALIDATED. On a stock we hold the save refuses it ("Call close_position
 *   first"); CEG and MU hit that 6 and 4 times on 2026-10-08.
 * - edit_triggers (update_thesis's trigger edits until 2026-11-18) says only
 *   the principal moves a safety line down, with no exception: the save
 *   refuses every agent's lowering on a stock we hold.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));

import { SAMPLE_PROMPTS } from "@/lib/agent/__fixtures__/sample-prompts";
import { situationText } from "@/lib/agent/situation-skills";
import { MODES } from "@/lib/agent/modes";
import { editTriggers } from "@/lib/agent/tools/edit-triggers";
import { analystBrief, floorsLine } from "@/lib/agent/analyst-brief";
import { instructionText } from "@/lib/agent/engine/instructions";

const HELD = "A stock we hold is sold, never dropped.";
const tool = (runMode: string) => editTriggers({ runId: "r", userId: "u", accountId: "a", runMode } as never) as unknown as { description: string };

it("the trigger run stops watching a stock we watch (the owner's call, 2026-11-19), and sells a stock we hold", () => {
  const prompt = SAMPLE_PROMPTS.tactical();
  expect(prompt.replace(/\s+/g, " ")).toContain("When you stop watching the stock, the reason you give for stopping is your note, and you write no other.");
  expect(prompt).not.toMatch(/change_status|INVALIDATED|ARCHIVED/);
  expect(prompt.replace(/\s+/g, " ")).toContain(HELD);
  // It can end a watch and can't reopen one; the morning run has both.
  expect(MODES.tactical.toolAllowlist as readonly string[]).toContain("stop_watching");
  expect(MODES.tactical.toolAllowlist as readonly string[]).not.toContain("watch_again");
  for (const t of ["stop_watching", "watch_again"]) expect(MODES["research-run"].toolAllowlist as readonly string[]).toContain(t);
});

it("who may lower a floor is a fact among the analyst's rules, from the owner's setting as it stands, and no text says it a second time (expert review F1-21)", () => {
  expect(floorsLine(true)).toBe("Floors: you can raise one, the owner's included (it stays theirs). Lowering or removing a floor, or a watch's Stop watching line, is the owner's.");
  expect(floorsLine(undefined)).toBe(floorsLine(true));
  expect(floorsLine(false)).toBe("Floors: you can raise or lower your own; one the owner set is theirs to move.");
  // Every run that works for an analyst reads it in the analyst's rules, once.
  // The chat reads its analysts' rules with get_analysts before each message: its own text carries none.
  for (const name of ["daily", "tactical", "chat", "writer"] as const) {
    const prompt = SAMPLE_PROMPTS[name]();
    expect([name, prompt.split(floorsLine(true)).length - 1]).toEqual([name, name === "chat" ? 0 : 1]);
    expect([name, /Only the owner lowers one|moves only up|only the owner moves a floor down|Agents can only tighten/.test(prompt)]).toEqual([name, false]);
  }
  expect(analystBrief({ name: "A", agentsOnlyRaiseStops: false })).toContain("- Floors: you can raise or lower your own; one the owner set is theirs to move.");
  // The trigger tool keeps the owner's own trigger; the setting is no longer said there.
  for (const runMode of ["MORNING_PLAN", "INTRADAY_TACTICAL", "PRINCIPAL_CHAT", "PORTFOLIO_MANAGER"]) {
    expect(tool(runMode).description).not.toContain("Agents can only tighten");
    expect(tool(runMode).description).toContain("A trigger the owner set is theirs: any change to it is refused, except raising their stop while the owner's setting keeps floors from going down, and it stays theirs.");
  }
  for (const file of ["holding-refresh.md", "after-buy.md", "trigger-run.md", "morning-run.md"]) expect([file, /lowers? (a|one) floor|moves only up|floor down/i.test(instructionText(file))]).toEqual([file, false]);
  expect(situationText("NEWS", true)).not.toContain("only moves up");
  expect(situationText("SALE_FIRED", true)).not.toMatch(/come down|re-draw/);
});

it("the review, which reaches stocks we hold in both runs, ends only a watch: a holding whose case broke is a proposed sale", () => {
  expect(situationText("REVIEW_DUE", false)).toContain("The case broke: stop watching.");
  expect(situationText("REVIEW_DUE", true)).not.toContain("stop watching");
  expect(situationText("REVIEW_DUE", true)).toContain("A KPI broke, a failure sign of its playbook happened, or its time limit came with the stock not working: propose the playbook's planned sale; hold only on new evidence.");
});

