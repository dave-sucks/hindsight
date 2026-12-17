/**
 * get_playbooks through the whole tool: each playbook as Settings → Playbook shows it, its words and its triggers in
 * its one text; a stock's analyst's playbooks first and then the stock's own, named once when it is among them.
 */
import { replayTool, thesisRow, agentConfigRow, accountRow, REPLAY_ANALYST_ID } from "@/lib/replay";

const real = () => jest.requireActual<typeof import("@/lib/agent/knowledge/playbooks")>("@/lib/agent/knowledge/playbooks");
const setups = () => jest.requireActual<typeof import("@/lib/agent/knowledge/setups")>("@/lib/agent/knowledge/setups");
const text = (id: string) => real().playbookText(setups().getSetup(id)!, real().playbookTemplates(null, id));

const ANALYST = agentConfigRow({ name: "Tech Leaders", setupIds: ["BASE_BREAKOUT", "MA_PULLBACK"] });
const read = (args: Record<string, unknown>, theses: Array<Record<string, unknown>> = []) =>
  replayTool("get-playbooks", "getPlaybooks", { seed: { agentConfig: [ANALYST], account: [accountRow()], thesis: theses }, args });

describe("get_playbooks", () => {
  it("a stock: its analyst's playbooks, then the stock's own named once when it is among them", async () => {
    const { modelSaw } = await read({ stock: "orcl" }, [thesisRow({ id: "orcl", ticker: "ORCL", setupId: "MA_PULLBACK" })]);
    expect(modelSaw).toBe(
      `## Tech Leaders' playbooks\n${text("BASE_BREAKOUT")}\n\n${text("MA_PULLBACK")}\n\n## $ORCL's playbook\nPullback to a rising moving average (MA_PULLBACK), among Tech Leaders' above.`,
    );
  });

  it("a stock on a playbook its analyst doesn't run: the stock's own in full after them", async () => {
    const { modelSaw } = await read({ stock: "ORCL" }, [thesisRow({ id: "orcl", ticker: "ORCL", setupId: "PEAD" })]);
    expect(String(modelSaw).startsWith(`## Tech Leaders' playbooks\n${text("BASE_BREAKOUT")}`)).toBe(true);
    expect(String(modelSaw).endsWith(`## $ORCL's playbook\n${text("PEAD")}`)).toBe(true);
  });

  it("the analyst's part reads the same for every one of its stocks, so it stays cached between runs", async () => {
    const a = String((await read({ stock: "ORCL" }, [thesisRow({ id: "orcl", ticker: "ORCL", setupId: "PEAD" })])).modelSaw);
    const b = String((await read({ stock: "NVDA" }, [thesisRow({ id: "nvda", ticker: "NVDA", setupId: "BASE_BREAKOUT" })])).modelSaw);
    const shared = `## Tech Leaders' playbooks\n${text("BASE_BREAKOUT")}\n\n${text("MA_PULLBACK")}\n\n`;
    expect([a.startsWith(shared), b.startsWith(shared)]).toEqual([true, true]);
  });

  it("a stock with no playbook says none", async () => {
    const { modelSaw } = await read({ stock: "ORCL" }, [thesisRow({ id: "orcl", ticker: "ORCL", setupId: null })]);
    expect(String(modelSaw).endsWith("## $ORCL's playbook\nnone")).toBe(true);
  });

  it("an analyst by name, any case, and a name already printed isn't printed twice", async () => {
    const { modelSaw, result } = await read({ analyst: "tech leaders", names: ["Base breakout", "PEAD"] });
    expect(modelSaw).toBe(
      `## Tech Leaders' playbooks\n${text("BASE_BREAKOUT")}\n\n${text("MA_PULLBACK")}\n\n## The playbooks\nBase breakout (BASE_BREAKOUT), above.\n\n${text("PEAD")}`,
    );
    // A row each on the run page, with the page the owner edits it on; the one named again is a line.
    const items = (result.data as { items: Array<{ kind: string; text: string; link?: { href: string } }> }).items;
    expect(items.map((i) => [i.kind, i.link?.href])).toEqual([
      ["generic", "/settings/playbook"],
      ["generic", "/settings/playbook"],
      ["generic", undefined],
      ["generic", "/settings/playbook"],
    ]);
  });

  it("an analyst, a playbook or a stock we don't have is said, with what there is", async () => {
    expect(String((await read({ analyst: "Nobody" })).modelSaw)).toContain("The analysts: Tech Leaders.");
    expect(String((await read({ names: ["Cup and handle"] })).modelSaw)).toContain("No playbook is named Cup and handle. The playbooks: Base breakout (BASE_BREAKOUT)");
    expect(String((await read({ stock: "ZZZ" })).modelSaw)).toContain("We have no thesis on $ZZZ");
  });

  it("its words and its triggers, nothing else: no record of ours, no marks of what a stock carries", async () => {
    const { modelSaw } = await read({ stock: "ORCL" }, [thesisRow({ id: "orcl", ticker: "ORCL", setupId: "BASE_BREAKOUT", triggers: [] })]);
    for (const gone of ["Our record", "On the stock", "Not on it"]) expect([gone, String(modelSaw).includes(gone)]).toEqual([gone, false]);
  });

  it("the floor trigger's block reads as the page does, with this account's closest distance", async () => {
    const plain = String((await read({ names: ["BASE_BREAKOUT"] })).modelSaw);
    expect(plain).toContain("\nThe floor trigger: If the buy names no floor: Under the base's low; Closest to the buy: 1 ATR.\n");
    const { modelSaw } = await replayTool("get-playbooks", "getPlaybooks", {
      seed: { agentConfig: [ANALYST], account: [accountRow({ setupOverrides: { BASE_BREAKOUT: { minAtr: 1.5 } } })] },
      args: { names: ["BASE_BREAKOUT"] },
    });
    expect(String(modelSaw)).toContain("Closest to the buy: 1.5 ATR.");
  });

  it("the run's own analyst's thesis on a ticker comes first", async () => {
    const other = thesisRow({ id: "other", ticker: "ORCL", setupId: "PEAD", analystId: "someone_else", updatedAt: new Date() });
    const mine = thesisRow({ id: "mine", ticker: "ORCL", setupId: "MA_PULLBACK", analystId: REPLAY_ANALYST_ID });
    const { modelSaw } = await read({ stock: "ORCL" }, [other, mine]);
    expect(String(modelSaw)).toContain("Pullback to a rising moving average (MA_PULLBACK), among Tech Leaders' above.");
  });
});
