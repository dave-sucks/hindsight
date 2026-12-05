/**
 * sp500-gics.test.ts: the S&P 500 table read as the backfill's pick for a
 * member (expert review 1.14-8). Never a guess: an unknown name or a sector
 * that disagrees is left out, and a changed table gives nothing.
 */
import { parseSp500Table } from "./sp500-gics";
import { GICS_SUB_INDUSTRY_NODES, gicsPlace } from "./gics";

const HEADER = `{| class="wikitable sortable" id="constituents"
|-
![[Ticker symbol|Symbol]]
! Security !! [[Global Industry Classification Standard|GICS]] Sector !! GICS Sub-Industry !! Headquarters Location`;

const row = (sym: string, sector: string, sub: string) => `|-
|| {{NyseSymbol|${sym}}}
|| [[${sym} Inc.]]
|| ${sector} 
|| ${sub} 
|| [[Somewhere]], USA`;

/** Enough members to read as the whole index: every sub-industry, cycled. */
function filler(n: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    const node = GICS_SUB_INDUSTRY_NODES[i % GICS_SUB_INDUSTRY_NODES.length];
    return row(`Z${i}`, gicsPlace(node.code)!.sector.name, node.name);
  });
}

const page = (rows: string[], header = HEADER) => `Intro text.\n${header}\n${rows.join("\n")}\n|}\n== Changes ==\n{| class="wikitable"\n|}`;

describe("the S&P 500 table", () => {
  it("reads each member's sub-industry by ticker, a class share with its dot, one-line rows too", () => {
    const t = parseSp500Table(
      page([
        row("BRK.B", "Financials", "Multi-Sector Holdings"),
        `|-\n| {{NasdaqSymbol|AAPL}} || [[Apple Inc.]] || Information Technology || Technology Hardware, Storage &amp; Peripherals<ref>x</ref> || Cupertino`,
        ...filler(460),
      ]),
    );
    expect(t).not.toBeNull();
    expect(gicsPlace(t!.byTicker.get("BRK.B"))!.subIndustry.name).toBe("Multi-Sector Holdings");
    expect(gicsPlace(t!.byTicker.get("AAPL"))!.subIndustry.name).toBe("Technology Hardware, Storage & Peripherals");
    expect(t!.skipped).toEqual([]);
  });

  it("leaves out a name not among the 163 and a sector that disagrees, and says why", () => {
    const t = parseSp500Table(page([row("XX", "Health Care", "Made-Up Sub-Industry"), row("YY", "Energy", "Semiconductors"), ...filler(460)]));
    expect(t!.byTicker.has("XX")).toBe(false);
    expect(t!.byTicker.has("YY")).toBe(false);
    expect(t!.skipped).toEqual([
      `XX: "Made-Up Sub-Industry" is not one of the 163`,
      `YY: "Semiconductors" is not in the sector the table names, "Energy"`,
    ]);
  });

  it("a changed table gives nothing, never a partial read: no table, a missing column, or far fewer than 500 rows", () => {
    expect(parseSp500Table("no table here")).toBeNull();
    expect(parseSp500Table(page(filler(460), HEADER.replace("GICS Sub-Industry", "Industry")))).toBeNull();
    expect(parseSp500Table(page(filler(100)))).toBeNull();
  });
});
