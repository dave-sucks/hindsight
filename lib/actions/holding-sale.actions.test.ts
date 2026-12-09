/**
 * A holding must carry a sale — the account's switch: an owner or editor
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

import { saveHoldingMustCarrySale } from "@/lib/actions/holding-sale.actions";

beforeEach(() => {
  jest.clearAllMocks();
  editorOrWhy.mockResolvedValue({ userId: "user-1", accountId: "acct-1" });
  accountUpdate.mockImplementation(async ({ data }) => ({ ...data }));
});

describe("saveHoldingMustCarrySale", () => {
  it("writes the user's own account only", async () => {
    expect(await saveHoldingMustCarrySale(false)).toEqual({ ok: true, on: false });
    expect(accountUpdate).toHaveBeenCalledWith({
      where: { id: "acct-1" },
      data: { holdingMustCarrySale: false },
      select: { holdingMustCarrySale: true },
    });
  });

  it("refuses a viewer and writes nothing", async () => {
    editorOrWhy.mockResolvedValue({ error: "View-only members can't do this." });
    expect(await saveHoldingMustCarrySale(false)).toEqual({ ok: false, error: "View-only members can't do this." });
    expect(accountUpdate).not.toHaveBeenCalled();
  });

  it("refuses anything but on or off", async () => {
    expect(await saveHoldingMustCarrySale("no" as unknown as boolean)).toMatchObject({ ok: false });
    expect(accountUpdate).not.toHaveBeenCalled();
  });
});
