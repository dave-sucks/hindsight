import { actedOn, itemCount, type ToolUIItem } from "./tool-result";

const proposal: ToolUIItem = {
  kind: "proposal",
  orderId: "o1",
  ticker: "ACME",
  direction: "LONG",
  action: "BUY",
  expiresAt: null,
};
const chat: ToolUIItem = {
  kind: "generic",
  text: "Narrow Tech Leaders to software. Why: …",
  link: { href: "/chat?message=x", label: "Open in chat" },
};
const line: ToolUIItem = { kind: "generic", text: "3 of 40 matched" };
const ticker: ToolUIItem = { kind: "ticker", ticker: "ACME", text: "Acme · $12.00" };
const table: ToolUIItem = {
  kind: "table",
  columns: ["Close"],
  rows: [{ ticker: "ACME", cells: ["$12.00"] }, { ticker: "BETA", cells: ["$8.00"] }],
};

describe("the fold rule", () => {
  it("opens a row you act on: a trade card or a suggested chat", () => {
    expect(actedOn([line, proposal])).toBe(true);
    expect(actedOn([chat])).toBe(true);
  });

  it("folds a read", () => {
    expect(actedOn([line, ticker, table])).toBe(false);
    expect(actedOn([])).toBe(false);
  });

  it("counts the stocks or trades a reply lists, not its sentences", () => {
    expect(itemCount([line, ticker, table, proposal])).toBe(4);
    expect(itemCount([line, chat])).toBe(0);
  });

  it("counts a table's rows with a ticker, not its sums (the record by playbook)", () => {
    const record: ToolUIItem = {
      kind: "table",
      columns: ["Trades", "Win rate", "Playbook"],
      rows: [{ cells: ["4", "50%", "Momentum"] }, { cells: ["2", "100%", "Breakout"] }],
    };
    expect(itemCount([line, record])).toBe(0);
    expect(itemCount([record, table])).toBe(2);
  });
});
