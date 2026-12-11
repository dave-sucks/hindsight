/**
 * One shape each (ER-150, T-53): a thesis is written to the model by the row's builder, a stock by the stock table's
 * writer, a trade by the trade line's writer. Each writer's own words live in its one file. This test fails when code
 * anywhere else writes one of those words, which means it writes a thesis, a stock or a trade another way: use the
 * writer instead (`rowForModel`, `stockTableLines` / `stockLines`, `proposalLine` / `proposalsText` / `proposalsTable`).
 *
 * Never widen it to let a change through. A new home for a shape's words is a second copy of the shape: fold it into the
 * writer. KNOWN holds the one wording left from before the build; its follow-up deletes it from here.
 */
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

const ROOT = join(__dirname, "..", "..");
const SCANNED = ["lib", "app", "components"];

/** Each shape's writer and the words only it writes, as they stand in its code. */
const SHAPES = [
  {
    shape: "a trade",
    home: "lib/agent/proposal-line.ts",
    words: ["`would realize ${", '"Made, lost or would realize"', "`waiting for the owner${"],
  },
  {
    shape: "a stock",
    home: "lib/agent/stock-table.ts",
    words: ['label: "Waiting for you"', 'label: "Off high since buy"', 'label: "Since watch"', 'label: "Since buy"'],
  },
  {
    shape: "a thesis",
    home: "lib/agent/row-for-model.ts",
    words: ['key: "proposal_waiting"', 'key: "conviction_rationale"', 'key: "said"', 'key: "belief"'],
  },
] as const;

/**
 * The wording of a waiting trade the stock's row still uses (`waitingTradeWords`, lib/proposals/waiting-words.ts),
 * from before the build: its own file and its one caller. Its follow-up, Hindsight Issues T-57, gives the row the
 * trade line and deletes this entry. A new caller fails.
 */
const KNOWN = { words: "waitingTradeWords(", homes: ["lib/proposals/waiting-words.ts", "lib/agent/row-for-model.ts"] };

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "generated" || name === "__fixtures__" || name.startsWith(".")) return [];
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** A file's code without its comments: a comment may name a shape's words. */
const code = (path: string) =>
  readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const SOURCES = SCANNED.flatMap((d) => files(join(ROOT, d))).map((path) => ({ file: relative(ROOT, path), text: code(path) }));

describe("one shape each (ER-150)", () => {
  it("reads the code it guards", () => {
    expect(SOURCES.length).toBeGreaterThan(500);
    for (const s of SHAPES) {
      const home = SOURCES.find((f) => f.file === s.home);
      expect([s.home, !!home]).toEqual([s.home, true]);
      for (const w of s.words) expect([s.home, w, home!.text.includes(w)]).toEqual([s.home, w, true]);
    }
  });

  for (const s of SHAPES) {
    it(`writes ${s.shape} in ${s.home} alone`, () => {
      const elsewhere = SOURCES.filter((f) => f.file !== s.home).flatMap((f) => s.words.filter((w) => f.text.includes(w)).map((w) => `${f.file}: ${w}`));
      expect(elsewhere).toEqual([]);
    });
  }

  it("words a waiting trade no new way: the row's old wording has its one caller", () => {
    expect(SOURCES.filter((f) => f.text.includes(KNOWN.words)).map((f) => f.file).sort()).toEqual([...KNOWN.homes].sort());
  });
});
