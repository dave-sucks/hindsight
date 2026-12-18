/**
 * The chat sees each analyst's room before it offers a buy. On 2026-10-15
 * the chat pinned to the Secular Compounder offered a MU buy and learned at
 * 10:57 from place_trade's refusal that the analyst held 8 of 8. Its eight
 * holdings were the ones at the 10-14 close, the rows used here. The chat's
 * up-front get_analysts call (lib/agent/engine/agents/chat.ts) reads them.
 */
import { replayTool, positionRow, agentConfigRow, REPLAY_ACCOUNT_ID } from "@/lib/replay";
import book from "@/lib/agent/__fixtures__/master-chat-writes-2026-10-14.json";

const SECULAR = "cmmqxola3000004lbj7c11bfn";

/** The chat's get_analysts read on the 10-14 close's book, as the model reads it. */
async function analystsRead(analyst?: string): Promise<string> {
  const seed = {
    agentConfig: book.analysts.map((a) => agentConfigRow({ ...a, accountId: REPLAY_ACCOUNT_ID })),
    position: book.positions.map((p) => positionRow({ ...p, accountId: REPLAY_ACCOUNT_ID, status: "OPEN" })),
  };
  const { modelSaw } = await replayTool("get-analysts", "getAnalysts", { seed, args: analyst ? { analyst } : {} });
  return String(modelSaw);
}

describe("the chat's up-front read carries each analyst's room", () => {
  it("pinned to the Secular Compounder: 8 of 8, FULL, in its brief", async () => {
    expect(await analystsRead(SECULAR)).toContain("- Positions: 8 of 8 — this analyst is FULL. place_trade will refuse any new buy until one closes.");
  });

  it("unpinned: one line per analyst (its row, ER-150), the full one named", async () => {
    const read = await analystsRead();
    expect(read).toContain("Analyst | Status | For | May cover | Positions | Trade size | Most in one stock | Playbooks\n");
    expect(read).toMatch(/\nSecular Compounder \(cmmqxola3000004lbj7c11bfn\) \| on · live \| [^|]*\| [^|]*\| 8 of 8 — this analyst is FULL\. place_trade will refuse any new buy until one closes\. \| \$10,000 \| \$20,000 \| /);
    expect(read).toMatch(/\nPEAD Specialist \([^)]+\) \| on · live \| [^|]*\| [^|]*\| 1 of 6 — 5 free\. \| \$14,000 \| \$28,000 \| /);
  });
});
