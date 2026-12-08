import { playbookFields } from "@/lib/agent/knowledge/playbook-fields";
import { getSetup, SETUPS } from "@/lib/agent/knowledge/setups";

const fields = (id: string) => playbookFields(getSetup(id)!);

describe("a playbook's rules kept as values, in words", () => {
  it("a chart key says the rule and how code prices it", () => {
    expect(fields("BASE_BREAKOUT").expects).toEqual({
      says: "20% above the base's high, in about 40 trading days. Wrong under the floor.",
      priced: "the pivot × 1.2, what a breakout buy expects.",
    });
    expect(fields("BASE_BREAKOUT").floor.says).toMatch(/^The base's low\. /);
    expect(fields("BASE_BREAKOUT").floor.priced).toBe("the low on the chart's Base line.");
  });

  it("a % above the buy, and a deadline counted back from the event", () => {
    expect(fields("EPISODIC_PIVOT").expects).toEqual({ says: "+25% from the buy, in about 30 trading days. Wrong under the floor.", priced: "the buy's price × 1.25." });
    expect(fields("PRE_CATALYST").expects.says).toBe("+20% from the buy, by 7 days before the event. Wrong under the floor.");
  });

  it("a field a playbook doesn't set says None", () => {
    expect(fields("COMPOUNDER_ACCUMULATION").expects).toEqual({ says: "None: no target and no deadline." });
    expect(fields("BASE_BREAKOUT").reportWindow.says).toBe("None: not tied to a report.");
    expect(fields("BASE_BREAKOUT").chase.says).toBe("None as a number: only what its Buy if trigger says.");
  });

  it("the drift's chase limit and report window", () => {
    expect(fields("PEAD").chase.says).toBe("At most 10% past the buy trigger's price.");
    expect(fields("PEAD").reportWindow.says).toBe("1 to 3 trading days after the report (the report day is 0).");
  });

  it("every playbook has words for every field, none of them a raw {key}", () => {
    for (const s of SETUPS) {
      for (const f of Object.values(playbookFields(s))) expect(`${f.says} ${f.priced ?? ""}`).not.toMatch(/\{\w+\}/);
    }
  });
});
