/**
 * written.test.ts — the voice scan reads what today's tools write (gap
 * g-voice-scan-on-outputs): every note, reason and line, from the calls as a
 * run made them, and tells a note from a one-line reason.
 */
import { kindOf, writtenBy } from "@/lib/agent/yardstick/written";

const NOTE = "MU reported a beat and the stock fell 3% on the day; the floor stays at $1,041 under the breakout.";

describe("writtenBy, on today's calls", () => {
  const calls = [
    { toolName: "write_note", input: { thesis_id: "t1", note: NOTE, verdict: "UNCHANGED" } },
    {
      toolName: "edit_triggers",
      input: {
        thesis_id: "t1",
        add: [{ condition: { watch: "price", is: "below", value: 1000 }, action: "REVIEW", reason: "A fresh leg lower is worth a look." }],
        edit: [{ id: "6bde", value: 148, reason: "The buy moves to the retest of the breakdown." }],
        remove: [{ id: "aa28", reason: "The old review line no longer means anything." }],
      },
    },
    { toolName: "sell", input: { thesis_id: "t2", note: "The owner sells NVDA: the report broke the belief." } },
    { toolName: "stop_watching", input: { thesis_id: "t3", reason: "GD broke below its 200-day and the shipbuilding case has no catalyst this year." } },
    { toolName: "place_trade", input: { thesis_id: "t4", size: "half", sell_reason: "Under the swing low the base has failed." } },
    { toolName: "submit_thesis", input: { bear_case: ["A rival cut prices 12% [WEB:x]", "Margins down 3 points [WEB:y]"], kpis: ["Bookings: on track at 10%+."], kpis_struck: [{ kpi: "Old line", reason: "It missed at 4%." }] } },
    { toolName: "get_stock_data", input: { ticker: "MU" } },
  ];
  const w = writtenBy(calls);
  const by = (tool: string) => w.filter((x) => x.tool === tool).map((x) => [x.field, x.text]);

  it("keeps a run's note, the chat's note on a trade and a closing note, each a note", () => {
    expect(by("write_note")).toEqual([["note", NOTE]]);
    expect(by("sell")).toEqual([["note", "The owner sells NVDA: the report broke the belief."]]);
    for (const x of w.filter((y) => ["write_note", "sell", "stop_watching"].includes(y.tool))) expect(kindOf(x)).toBe("note");
  });

  it("keeps each trigger's reason, a removed one's too, and the sale line's, each a reason", () => {
    expect(by("edit_triggers").map(([f]) => f)).toEqual(["add.reason", "edit.reason", "remove.reason"]);
    expect(by("place_trade")).toEqual([["sell_reason", "Under the swing low the base has failed."]]);
    for (const x of w.filter((y) => y.tool === "edit_triggers" || y.tool === "place_trade")) expect(kindOf(x)).toBe("reason");
  });

  it("reads a list field line by line: the Writer's bear case, its KPIs and a struck KPI's reason", () => {
    expect(by("submit_thesis")).toEqual([
      ["bear_case[]", "A rival cut prices 12% [WEB:x]"],
      ["bear_case[]", "Margins down 3 points [WEB:y]"],
      ["kpis[]", "Bookings: on track at 10%+."],
      ["kpis_struck[].kpi", "Old line"],
      ["kpis_struck[].reason", "It missed at 4%."],
    ]);
  });

  it("writes nothing for a read", () => {
    expect(by("get_stock_data")).toEqual([]);
  });

  it("counts an older file's notes as notes", () => {
    expect(kindOf({ tool: "update_thesis", field: "rationale" })).toBe("note");
    expect(kindOf({ tool: "close_position", field: "notes" })).toBe("note");
    expect(kindOf({ tool: "manage_position", field: "reason" })).toBe("note");
    expect(kindOf({ tool: "submit_thesis", field: "rationale" })).toBe("other");
  });
});
