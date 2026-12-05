/**
 * The morning run's step cap is the mode's number (lib/agent/modes.ts), not one of its own.
 * Production, 2026-10-30: the Secular Compounder's run was cut off at 30 steps, with its second
 * close-out (then complete_run) refused and FTNT still owed; the mode said 65. Of 48 morning runs in
 * the 30 days to 2026-11-15 that was the only one at the cap, the others ending at 6 to 22.
 *
 * The run's loop has two turns now (the work-list message, expert review 5.3-5); they share the cap.
 */
import { readFileSync } from "fs";

const source = readFileSync("lib/inngest/functions/morning-research.ts", "utf8");

describe("morning-research's step caps", () => {
  it("the loop's one stop rule is the cap its turn is given", () => {
    expect(source.match(/stepCountIs\(/g)).toHaveLength(1);
    expect(source).toMatch(/stopWhen: \[stepCountIs\(maxSteps\),/);
  });

  it("the first turn gets the mode's maxSteps, the work-list turn what the first left", () => {
    expect(source).toMatch(/turn\(\{ prompt: userPrompt \}, "Main", MODES\["research-run"\]\.maxSteps\)/);
    expect(source).toMatch(/"Work list",\s*MODES\["research-run"\]\.maxSteps - steps\.length,/);
  });

  it("no other loop in the file carries a literal 30 or 65 of its own", () => {
    expect(source).not.toMatch(/stepCountIs\((30|65)\)/);
  });
});
