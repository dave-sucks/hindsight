// The anon key ships to the browser, so every public table is RLS-locked. Tables older than the
// 2026-06-10 lockdown were locked by hand; every newer one must lock itself in a migration.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const MIGRATIONS = path.join(__dirname, "../../prisma/migrations");
const LOCKDOWN = "20260610";

const migrations = readdirSync(MIGRATIONS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const sql = (name: string) => readFileSync(path.join(MIGRATIONS, name, "migration.sql"), "utf8");
const names = (text: string, re: RegExp) => [...text.matchAll(re)].map((m) => m[1]);

test("every table created since the lockdown enables row-level security", () => {
  const created = new Set<string>();
  const locked = new Set<string>();
  for (const m of migrations) {
    const text = sql(m);
    if (m >= LOCKDOWN) for (const t of names(text, /CREATE TABLE (?:IF NOT EXISTS )?"(\w+)"/g)) created.add(t);
    for (const t of names(text, /DROP TABLE (?:IF EXISTS )?"(\w+)"/g)) created.delete(t);
    for (const t of names(text, /ALTER TABLE "(\w+)" ENABLE ROW LEVEL SECURITY/g)) locked.add(t);
  }
  expect([...created].filter((t) => !locked.has(t))).toEqual([]);
});
