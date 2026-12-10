import { AGENTS } from "@/lib/agent/engine/agents";
import { RUNS_MODE_OPTIONS } from "@/lib/runs/modes";
import { relativeTime, runModeOf } from "./agent-runs";

describe("runModeOf", () => {
  it("gives every agent a run mode the Runs filter lists, the chat aside", () => {
    const listed = new Set(RUNS_MODE_OPTIONS.map((o) => o.value));
    for (const a of AGENTS) {
      const mode = runModeOf(a.id);
      if (a.id === "chat") expect(mode).toBe("PRINCIPAL_CHAT");
      else expect(listed.has(mode)).toBe(true);
    }
  });

  it("puts every discovery agent on the discovery runs", () => {
    expect(runModeOf("discovery_leaders")).toBe("DISCOVERY");
    expect(runModeOf("discovery")).toBe("DISCOVERY");
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-12-09T20:00:00Z");
  it("reads in minutes, hours, days, then the date", () => {
    expect(relativeTime("2026-12-09T19:59:30Z", now)).toBe("just now");
    expect(relativeTime("2026-12-09T19:48:00Z", now)).toBe("12m ago");
    expect(relativeTime("2026-12-09T17:00:00Z", now)).toBe("3h ago");
    expect(relativeTime("2026-12-07T20:00:00Z", now)).toBe("2d ago");
    expect(relativeTime("2026-11-20T20:00:00Z", now)).toBe("Nov 20");
  });
});
