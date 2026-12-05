import { zipSync, strToU8 } from "fflate";
import { readXlsxRows, parseHoldings } from "./spdr-holdings";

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
