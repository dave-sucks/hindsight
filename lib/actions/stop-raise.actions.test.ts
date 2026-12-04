/**
 * Agents can only raise a stop — the account's switch: an owner or editor
 * saves it on their own account, a viewer can't.
 */

const editorOrWhy = jest.fn();
jest.mock("@/lib/auth/editor", () => ({
  editorOrWhy: (...a: unknown[]) => editorOrWhy(...a),
}));

const accountUpdate = jest.fn();
jest.mock("@/lib/prisma", () => ({
  prisma: { account: { update: (...a: unknown[]) => accountUpdate(...a) } },
}));

import { saveAgentsOnlyRaiseStops } from "@/lib/actions/stop-raise.actions";

beforeEach(() => {
  jest.clearAllMocks();
  editorOrWhy.mockResolvedValue({ userId: "user-1", accountId: "acct-1" });
  accountUpdate.mockImplementation(async ({ data }) => ({ ...data }));
});

describe("saveAgentsOnlyRaiseStops", () => {
  it("writes the user's own account only", async () => {
    expect(await saveAgentsOnlyRaiseStops(false)).toEqual({ ok: true, on: false });
    expect(accountUpdate).toHaveBeenCalledWith({
      where: { id: "acct-1" },
      data: { agentsOnlyRaiseStops: false },
      select: { agentsOnlyRaiseStops: true },
    });
  });

  it("refuses a viewer and writes nothing", async () => {
    editorOrWhy.mockResolvedValue({ error: "View-only members can't do this." });
    expect(await saveAgentsOnlyRaiseStops(false)).toEqual({ ok: false, error: "View-only members can't do this." });
    expect(accountUpdate).not.toHaveBeenCalled();
  });

  it("refuses anything but on or off", async () => {
    expect(await saveAgentsOnlyRaiseStops("no" as unknown as boolean)).toMatchObject({ ok: false });
    expect(accountUpdate).not.toHaveBeenCalled();
  });
});
