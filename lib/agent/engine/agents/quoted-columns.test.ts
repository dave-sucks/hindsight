/**
 * The column names an agent's text quotes are the stock table's own
 * (lib/agent/stock-table.ts): a renamed column fails here, not silently in a
 * run that reviews for a column that is gone (the #1250 review).
 */
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { HELD_COLUMNS, WATCH_COLUMNS } from "@/lib/agent/stock-table";

const LABELS = new Set([...HELD_COLUMNS, ...WATCH_COLUMNS].map((c) => c.label));
const DIRS = [__dirname, join(__dirname, "..", "skills")];
const texts = DIRS.flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".md")).map((f) => ({ file: f, text: readFileSync(join(d, f), "utf8") })));

/** The columns each text names, in parentheses, as the table heads them. */
const QUOTED: Record<string, string[]> = {
  "portfolio-manager.md": ["Off 52w high", "vs S&P, 1-month"],
};

describe("the column names an agent's text quotes", () => {
  it.each(Object.entries(QUOTED))("%s quotes columns the stock table has", (file, labels) => {
    const text = texts.find((t) => t.file === file)?.text ?? "";
    for (const label of labels) {
      expect(LABELS.has(label)).toBe(true);
      expect(text).toContain(`(${label})`);
    }
  });

  it("every column-like name in parentheses in any agent's text or skill is a column, and is listed above", () => {
    const found = texts.flatMap(({ file, text }) => [...text.matchAll(/\(((?:vs |Off |Since )[^()]{2,30})\)/g)].map((m) => ({ file, label: m[1] })));
    for (const { file, label } of found) {
      expect({ file, label, column: LABELS.has(label) }).toEqual({ file, label, column: true });
      expect(QUOTED[file] ?? []).toContain(label);
    }
  });
});
