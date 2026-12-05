/**
 * universe.test.ts: the analyst's fence against a stock's saved GICS sector.
 *
 *   1. The fence holds canonical GICS sector names ("Information Technology").
 *   2. The stock's sector is its saved GICS sector, read from its
 *      sub-industry code; the vendor's word is never read.
 *   3. A stock not yet classified has no sector: the check is inconclusive.
 *   4. Held and watched stocks bypass the fence; the exclusion list wins.
 */

import { checkUniverse } from "./universe";
import { parentSectorOf } from "@/lib/universe/canonical";
import { gicsPlace } from "@/lib/universe/gics";

const sectorOf = (code: string) => gicsPlace(code)!.sector.name;

describe("parentSectorOf", () => {
  it("reads an industry's sector from the GICS table", () => {
    expect(parentSectorOf("Semiconductors & Semiconductor Equipment")).toBe("Information Technology");
    expect(parentSectorOf("Software")).toBe("Information Technology");
    expect(parentSectorOf("Biotechnology")).toBe("Health Care");
    expect(parentSectorOf("Automobiles")).toBe("Consumer Discretionary");
    expect(parentSectorOf("Banks")).toBe("Financials");
  });

  it("returns null for non-GICS strings", () => {
    expect(parentSectorOf("AI Capex")).toBeNull();
  });
});

describe("checkUniverse", () => {
  const ITFence = { sectors: ["Information Technology"] };

  it("passes a stock whose saved sector is in the fence", () => {
    const res = checkUniverse({ ticker: "NVDA", sector: sectorOf("45301020") }, ITFence);
    expect(res.inUniverse).toBe(true);
    expect(res.matched.sector).toBe("Information Technology");
  });

  it("puts CSCO in Information Technology, where Finnhub's word had it in Communication Services", () => {
    const res = checkUniverse({ ticker: "CSCO", sector: sectorOf("45201020") }, ITFence);
    expect(res.inUniverse).toBe(true);
  });

  it("fails a stock whose saved sector is outside the fence", () => {
    const res = checkUniverse({ ticker: "XOM", sector: sectorOf("10102010") }, ITFence);
    expect(res.inUniverse).toBe(false);
    expect(res.failedReasons[0]).toMatch(/Energy/);
  });

  it("is inconclusive for a stock not yet classified", () => {
    const res = checkUniverse({ ticker: "NEWCO", sector: null }, ITFence);
    expect(res.inUniverse).toBe(true);
    expect(res.matched.sector).toBeUndefined();
  });

  it("reads a legacy fence value through the sector aliases", () => {
    const res = checkUniverse({ ticker: "MSFT", sector: sectorOf("45103020") }, { sectors: ["TECHNOLOGY"] });
    expect(res.inUniverse).toBe(true);
  });

  it("bypasses the fence for a held position", () => {
    const res = checkUniverse(
      { ticker: "NVDA", sector: sectorOf("45301020") },
      { sectors: ["Health Care"], positionTickers: ["NVDA"] },
    );
    expect(res.inUniverse).toBe(true);
    expect(res.matched.bypass).toBe("position");
  });

  it("bypasses the fence for a watched stock", () => {
    const res = checkUniverse(
      { ticker: "TSLA", sector: sectorOf("25102010") },
      { sectors: ["Information Technology"], watchlistTickers: ["TSLA"] },
    );
    expect(res.inUniverse).toBe(true);
    expect(res.matched.bypass).toBe("watchlist");
  });

  it("still hard-rejects an excluded stock even if held", () => {
    const res = checkUniverse(
      { ticker: "NVDA", sector: sectorOf("45301020") },
      { sectors: ["Information Technology"], positionTickers: ["NVDA"], exclusionList: ["NVDA"] },
    );
    expect(res.inUniverse).toBe(false);
    expect(res.excluded).toBe(true);
  });

  it("honors the 'no filter' semantics on empty dimensions", () => {
    expect(checkUniverse({ ticker: "AAPL", sector: sectorOf("45202030") }, {}).inUniverse).toBe(true);
  });
});
