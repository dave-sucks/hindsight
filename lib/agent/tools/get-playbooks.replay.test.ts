/**
 * get_playbooks on a book of two analysts: a stock is read against the analyst asked, else the run's, else the
 * stock's own; then the stock's own playbook, named when it is among them. With nothing, every playbook a line with
 * the analysts who trade it. A name it doesn't know names what there is.
 */
import { replayTool, agentConfigRow, thesisRow, REPLAY_ANALYST_ID } from "@/lib/replay";

const OTHER = "analyst_other";
const seed = {
  agentConfig: [
    agentConfigRow({ id: REPLAY_ANALYST_ID, name: "Case Analyst", setupIds: ["PEAD", "MA_PULLBACK"] }),
    agentConfigRow({ id: OTHER, name: "Other Analyst", setupIds: ["BASE_BREAKOUT"] }),
  ],
  thesis: [
    thesisRow({ id: "t_nvda", ticker: "NVDA", setupId: "PEAD", status: "HOLDING" }),
    thesisRow({ id: "t_csco", ticker: "CSCO", setupId: "BASE_BREAKOUT", status: "WATCHING", analystId: OTHER }),
  ],
};

async function read(args: Record<string, unknown>, ctx: Record<string, unknown> = {}): Promise<string> {
  const { result } = await replayTool("get-playbooks", "getPlaybooks", { seed, args, ctx });
  return String((result as { summary?: string }).summary);
}

describe("get_playbooks", () => {
  it("a stock of the run's analyst: its playbooks, the stock's own named among them", async () => {
    const text = await read({ ticker: "nvda" });
    expect(text).toContain("## Case Analyst's playbooks");
    expect(text).toContain("Post-earnings drift");
    expect(text).toContain("Pullback to a rising moving average");
    expect(text).toContain("among Case Analyst's above");
  });

  it("another analyst's stock is read against the run's analyst, then the stock's own playbook", async () => {
    const text = await read({ ticker: "CSCO" });
    expect(text).toContain("## Case Analyst's playbooks");
    expect(text).toContain("## $CSCO's playbook");
    expect(text).toContain("Base breakout");
  });

  it("with no analyst on the run, the stock's own analyst", async () => {
    const text = await read({ ticker: "CSCO" }, { analystId: null });
    expect(text).toContain("## Other Analyst's playbooks");
    expect(text).not.toContain("Case Analyst");
  });

  it("an analyst asked is the one read, on any stock", async () => {
    const text = await read({ ticker: "NVDA", analyst: "other analyst" });
    expect(text).toContain("## Other Analyst's playbooks");
    expect(text).toContain("## $NVDA's playbook");
    expect(text).toContain("Post-earnings drift");
  });

  it("a stock we have no thesis on, with no analyst, says so", async () => {
    expect(await read({ ticker: "ZZZ" }, { analystId: null })).toBe("We have no thesis on $ZZZ, so it has no analyst or playbook of ours. Read a playbook by its name in names.");
  });

  it("a name it doesn't know names what there is", async () => {
    expect(await read({ analyst: "Nobody" })).toBe("No analyst of ours is named Nobody. On this account: Case Analyst, Other Analyst.");
    expect(await read({ names: ["Nothing like it"] })).toMatch(/^No playbook is named Nothing like it\. The playbooks: /);
  });

  it("with nothing, every playbook a line with the analysts who trade it, and how to read one whole", async () => {
    const text = await read({});
    expect(text.split("\n")[0]).toBe("## The playbooks");
    expect(text).toMatch(/Post-earnings drift.*Traded by Case Analyst\./);
    expect(text).toMatch(/Base breakout.*Traded by Other Analyst\./);
    expect(text.split("\n").pop()).toMatch(/^Read one whole with names: \["/);
  });
});
