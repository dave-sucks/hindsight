/**
 * the_bets: the account's bets the Writer names a stock's from (expert review 1.10-2).
 */
import { betsText } from "./the-bets";

describe("the account's bets", () => {
  it("lists each bet with its stocks held and watched, the most held first", () => {
    expect(
      betsText([
        { ticker: "GLW", status: "WATCHING", bet: "AI data-center spending" },
        { ticker: "mu", status: "HOLDING", bet: "AI data-center spending" },
        { ticker: "NVDA", status: "HOLDING", bet: " AI data-center spending " },
        { ticker: "LLY", status: "WATCHING", bet: "Obesity drugs" },
        { ticker: "SHOP", status: "HOLDING", bet: null },
      ]),
    ).toBe(["## The account's bets", "- AI data-center spending: held MU, NVDA; watched GLW", "- Obesity drugs: watched LLY"].join("\n"));
  });

  it("says when none is named yet", () => {
    expect(betsText([{ ticker: "SHOP", status: "HOLDING", bet: null }])).toBe("## The account's bets\nNo stock's bet is named yet.");
  });
});
