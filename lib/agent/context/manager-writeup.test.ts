/**
 * manager_writeup for an analyst (Discovery): What the account needs, from
 * the Portfolio Manager's newest write-up in the analyst's book within 7
 * days, dated. The write-up below is the LIVE book's of 2026-11-25, its
 * other sections cut short.
 */
const latest = jest.fn();
jest.mock("@/lib/agent/portfolio-manager/run", () => ({ latestWriteup: (...a: unknown[]) => latest(...a), writeupOn: async () => null }));

import { accountNeeds, managerWriteup } from "./manager-writeup";

const WRITEUP = `### Where the money is
Mostly cash, and one AI bet.

### The ranking
1. MU, the cleanest of the chips.

### What I did
Nothing.

### Open questions
Whether to trim GEV.

### What the account needs
The account still needs more businesses with their own demand drivers and less dependence on the market's AI mood.

Insurance, healthcare, payments, exchanges, and steadier industrials still make the most sense for the next adds.`;

const run = (now: string) =>
  ({ now: new Date(now), subject: { kind: "analyst", userId: "u", accountId: "acct", environment: "LIVE", analystId: "pead" } }) as never;
const analyst = managerWriteup.analyst as (r: never) => Promise<string | null>;

describe("accountNeeds", () => {
  it("is the last section, without its heading", () => {
    expect(accountNeeds(WRITEUP)).toBe(
      "The account still needs more businesses with their own demand drivers and less dependence on the market's AI mood.\n\nInsurance, healthcare, payments, exchanges, and steadier industrials still make the most sense for the next adds.",
    );
  });
  it("stops at the next heading, and is null when the write-up has none", () => {
    expect(accountNeeds("### What the account needs\nHealth care.\n\n### P.S.\nx")).toBe("Health care.");
    expect(accountNeeds("### Where the money is\nCash.")).toBeNull();
  });
});

describe("manager_writeup for an analyst", () => {
  it("reads the newest write-up in the analyst's book, its needs dated", async () => {
    latest.mockResolvedValueOnce({ text: WRITEUP, writtenOn: "Wed, Nov 25", at: new Date("2026-11-25T14:31:00Z") });
    expect(await analyst(run("2026-11-27T22:00:00Z"))).toBe(
      "## What the account needs (the Portfolio Manager, Wed, Nov 25)\nThe account still needs more businesses with their own demand drivers and less dependence on the market's AI mood.\n\nInsurance, healthcare, payments, exchanges, and steadier industrials still make the most sense for the next adds.",
    );
    expect(latest).toHaveBeenLastCalledWith(expect.objectContaining({ accountId: "acct", environment: "LIVE" }));
  });
  it("leaves it out when the newest is older than 7 days, or written after the run's moment", async () => {
    latest.mockResolvedValue({ text: WRITEUP, writtenOn: "Wed, Nov 25", at: new Date("2026-11-25T14:31:00Z") });
    expect(await analyst(run("2026-12-03T22:00:00Z"))).toBeNull();
    expect(await analyst(run("2026-11-24T22:00:00Z"))).toBeNull();
    latest.mockReset();
  });
});
