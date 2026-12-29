/** The Twin setting on an analyst: the owner picks a paper analyst of his account, never itself, or None. */
import { prismaDouble, agentConfigRow, REPLAY_ACCOUNT_ID } from "@/lib/replay";

let db = prismaDouble({});
jest.mock("@/lib/prisma", () => ({
  get prisma() {
    return db;
  },
}));
jest.mock("@/lib/auth/session", () => ({ getSessionUser: async () => ({ id: "user_owner" }) }));
jest.mock("@/lib/auth/account", () => ({ getAccountId: async () => REPLAY_ACCOUNT_ID, getUserRole: async () => "OWNER" }));
jest.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { getAnalystDetail, updateAnalystField } from "./analyst.actions";

const twinOf = () => db.store.agentConfig.find((a) => a.id === "an_live")?.twinAnalystId;

beforeEach(() => {
  db = prismaDouble({
    agentConfig: [
      agentConfigRow({ id: "an_live", name: "Drift", tradingEnvironment: "LIVE", twinAnalystId: null }),
      agentConfigRow({ id: "an_live_2", name: "Compounder", tradingEnvironment: "LIVE" }),
      agentConfigRow({ id: "an_paper", name: "Mergers", enabled: false }),
      agentConfigRow({ id: "an_paper_2", name: "Drift on paper" }),
      agentConfigRow({ id: "an_theirs", name: "Theirs", accountId: "another-account" }),
    ],
  });
});

it("offers the account's paper analysts, never itself", async () => {
  expect((await getAnalystDetail("an_live"))?.config).toMatchObject({ twinAnalystId: null, twinChoices: [{ id: "an_paper_2", name: "Drift on paper" }, { id: "an_paper", name: "Mergers" }] });
  expect((await getAnalystDetail("an_paper"))?.config.twinChoices).toEqual([{ id: "an_paper_2", name: "Drift on paper" }]);
});

it("saves the pick, and None clears it", async () => {
  await updateAnalystField("an_live", "twinAnalystId", "an_paper");
  expect(twinOf()).toBe("an_paper");
  await updateAnalystField("an_live", "twinAnalystId", null);
  expect(twinOf()).toBeNull();
});

it.each([["itself", "an_live"], ["a Live analyst", "an_live_2"], ["another account's", "an_theirs"]])("refuses %s, and saves nothing", async (_who, id) => {
  await expect(updateAnalystField("an_live", "twinAnalystId", id)).rejects.toThrow("A twin is another analyst on this account that trades on Paper.");
  expect(twinOf()).toBeNull();
});
