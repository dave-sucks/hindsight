import { passedLine, passedTable, type PassedFacts } from "./passed-line";

// ZS passed on Nov 12 at Nov 11's close of $212.40, now $230.00 (+8.3%), the S&P +1.2% over the same days.
const zs: PassedFacts = {
  thesisId: "t_zs", ticker: "ZS", status: "PASSED", retiredReason: null, on: "2026-11-12T15:00:00.000Z", why: "Too extended above its base. Wait for a reset.",
  analyst: "Tech Leaders", closeThen: { date: "2026-11-11", close: 212.4 }, now: { price: 230, close: null }, spSince: 0.012,
};
const keys: PassedFacts = { ...zs, thesisId: "t_keys", ticker: "KEYS", status: "RETIRED", retiredReason: "SOLD", why: null, analyst: null, now: { price: 190, close: "2026-12-09" }, closeThen: { date: "2026-11-11", close: 200 }, spSince: -0.004 };

describe("a stock passed on or dropped", () => {
  it("is one line for the agent and one row of the run page's table, in the same words", () => {
    expect(passedLine(zs)).toBe('ZS · passed Nov 12 at $212.40, Nov 11\'s close · Tech Leaders · "Too extended above its base." · now $230.00, +8.3% since; S&P +1.2% · id t_zs');
    const t = passedTable([zs, keys]);
    expect(t.columns).toEqual(["Ended", "Close then", "Price", "Since", "S&P since", "Analyst", "Why"]);
    expect(t.rows[0]).toEqual({
      ticker: "ZS",
      cells: ["passed Nov 12", "$212.40, Nov 11", "$230.00", { text: "+8.3%", tone: "pos" }, { text: "+1.2%", tone: "pos" }, "Tech Leaders", "Too extended above its base."],
    });
    expect(t.rows[1].cells).toEqual(["sold Nov 12", "$200.00, Nov 11", "$190.00, Dec 9's close", { text: "−5.0%", tone: "neg" }, { text: "−0.4%", tone: "neg" }, "—", "no reason kept"]);
  });
});
