import { alpacaTerms, fillInTerms, orderTermsProblem, parseTerms, termsOf, termsWords, buyChasePctProblem, MARKET_DAY } from "./order-terms";

describe("the ticket's fill-in: the owner's chase on a buy, the market on a sale", () => {
  it("a buy fired at $220.55 with a 3% chase is a Day limit at $227.17", () => {
    expect(fillInTerms({ side: "BUY", intent: "OPEN", price: 220.55, chasePct: 3 })).toEqual({ type: "LIMIT", limitPrice: 227.17, stopPrice: null, timeInForce: "DAY" });
  });
  it("an add is priced the same way", () => {
    expect(fillInTerms({ side: "BUY", intent: "ADD", price: 100, chasePct: 3 })).toMatchObject({ type: "LIMIT", limitPrice: 103 });
  });
  it.each([
    ["a sale", "SELL", "CLOSE"],
    ["a trim", "SELL", "PARTIAL_CLOSE"],
    ["a short", "SELL", "OPEN"],
    ["a cover", "BUY", "CLOSE"],
  ])("%s goes at the market for the day", (_n, side, intent) => {
    expect(fillInTerms({ side, intent, price: 100, chasePct: 3 })).toEqual(MARKET_DAY);
  });
  it("a buy with no price to start from goes at the market", () => {
    expect(fillInTerms({ side: "BUY", intent: "OPEN", price: null, chasePct: 3 })).toEqual(MARKET_DAY);
  });
});

describe("what the broker can't take is refused with what to do instead", () => {
  it("a limit needs its price, a stop limit both", () => {
    expect(orderTermsProblem({ type: "LIMIT", limitPrice: null, stopPrice: null, timeInForce: "DAY" }, { quantity: 10 })).toBe("Enter the limit price.");
    expect(orderTermsProblem({ type: "STOP_LIMIT", limitPrice: 10, stopPrice: null, timeInForce: "DAY" }, { quantity: 10 })).toBe("Enter the stop price.");
    expect(orderTermsProblem({ type: "STOP_LIMIT", limitPrice: 10, stopPrice: 9.5, timeInForce: "GTC" }, { quantity: 10 })).toBeNull();
  });
  it("Good till cancelled on part of a share: Alpaca takes those only for the day", () => {
    expect(orderTermsProblem({ type: "LIMIT", limitPrice: 10, stopPrice: null, timeInForce: "GTC" }, { quantity: 2.5 })).toMatch(/only for the day: choose Day, or make the shares a whole number/);
    expect(orderTermsProblem({ type: "LIMIT", limitPrice: 10, stopPrice: null, timeInForce: "DAY" }, { quantity: 2.5 })).toBeNull();
  });
});

describe("the terms in words and on the wire", () => {
  it("reads as one short phrase", () => {
    expect(termsWords({ type: "LIMIT", limitPrice: 227.17, stopPrice: null, timeInForce: "DAY" })).toBe("Limit $227.17, Day");
    expect(termsWords(MARKET_DAY)).toBe("Market, Day");
    expect(termsWords({ type: "STOP_LIMIT", limitPrice: 89, stopPrice: 90, timeInForce: "GTC" })).toBe("Stop limit $90.00, limit $89.00, Good till cancelled");
  });
  it("goes to Alpaca with only the prices its type uses", () => {
    expect(alpacaTerms({ type: "LIMIT", limitPrice: 227.17, stopPrice: 5, timeInForce: "GTC" })).toEqual({ type: "limit", time_in_force: "gtc", limit_price: "227.17" });
    expect(alpacaTerms(MARKET_DAY)).toEqual({ type: "market", time_in_force: "day" });
  });
  it("an order row from before the ticket reads as Market, Day", () => {
    expect(termsOf({ orderType: "MARKET", limitPrice: null, stopPrice: null, timeInForce: null })).toEqual(MARKET_DAY);
  });
  it("a request body's terms are read, anything else is not", () => {
    expect(parseTerms({ type: "LIMIT", limitPrice: 10, timeInForce: "DAY" })).toEqual({ type: "LIMIT", limitPrice: 10, stopPrice: null, timeInForce: "DAY" });
    expect(parseTerms({ type: "IOC", timeInForce: "DAY" })).toBeNull();
    expect(parseTerms("LIMIT")).toBeNull();
  });
  it("the chase is 0 to 50%", () => {
    expect(buyChasePctProblem(3)).toBeNull();
    expect(buyChasePctProblem(60)).toBe("Enter 0 to 50%.");
  });
});
