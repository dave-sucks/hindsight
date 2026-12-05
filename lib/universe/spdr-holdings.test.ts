import { zipSync, strToU8 } from "fflate";
import { readXlsxRows, parseHoldings, parseIndexWeights } from "./spdr-holdings";

function xlsx(rows: string[][]): Uint8Array {
  const strings: string[] = [];
  const idx = (s: string) => (strings.includes(s) ? strings.indexOf(s) : strings.push(s) - 1);
  const sheet = rows
    .map((r, i) => `<row r="${i + 1}">${r.map((c, j) => `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="s"><v>${idx(c)}</v></c>`).join("")}</row>`)
    .join("");
  return zipSync({
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`),
    "xl/sharedStrings.xml": strToU8(`<sst>${strings.map((s) => `<si><t>${s.replace(/&/g, "&amp;")}</t></si>`).join("")}</sst>`),
  });
}

describe("the SPDR holdings file", () => {
  it("reads the stocks under the Ticker header and drops cash lines", () => {
    const file = xlsx([
      ["Fund Name:", "The Technology Select Sector SPDR Fund"],
      ["Name", "Ticker", "Weight"],
      ["NVIDIA CORP", "NVDA", "14.1"],
      ["AT&T INC", "T", "1.0"],
      ["BERKSHIRE HATHAWAY INC CL B", "BRK.B", "1.0"],
      ["US DOLLAR", "CASH_USD", "0.1"],
    ]);
    const got = parseHoldings(readXlsxRows(file), "XLK", "Information Technology");
    expect(got.map((h) => h.ticker)).toEqual(["NVDA", "T", "BRK.B"]);
    expect(got[1].name).toBe("AT&T INC");
    expect(got[0].sector).toBe("Information Technology");
  });

  it("returns nothing for a file with no Ticker header", () => {
    expect(parseHoldings(readXlsxRows(xlsx([["a", "b"]])), "XLK", "Information Technology")).toEqual([]);
  });
});

describe("SPY's file: each name's weight in the S&P 500 (the heatmap's box sizes, expert review 1.14-11)", () => {
  it("reads ticker, name and weight under the header, the dates and cash lines dropped", () => {
    const file = xlsx([
      ["Fund Name:", "SPDR S&P 500 ETF Trust"],
      ["Holdings:", "As of 03-Dec-2026"],
      ["Name", "Ticker", "Identifier", "SEDOL", "Weight", "Sector", "Shares Held", "Local Currency"],
      ["APPLE INC", "AAPL", "037833100", "2046251", "7.911397", "-", "1.79E8", "USD"],
      ["BERKSHIRE HATHAWAY INC CL B", "BRK-B", "084670702", "2073390", "1.6", "-", "1E7", "USD"],
      ["US DOLLAR", "CASH_USD", "", "", "0.05", "-", "", "USD"],
      ["NO WEIGHT", "XYZ", "", "", "", "-", "", "USD"],
    ]);
    expect(parseIndexWeights(readXlsxRows(file))).toEqual([
      { ticker: "AAPL", name: "APPLE INC", weight: 7.911397 },
      { ticker: "BRK.B", name: "BERKSHIRE HATHAWAY INC CL B", weight: 1.6 },
    ]);
  });
  it("a file with no Weight column gives nothing, never a guessed size", () => {
    expect(parseIndexWeights(readXlsxRows(xlsx([["Name", "Ticker"], ["APPLE INC", "AAPL"]])))).toEqual([]);
  });
});
