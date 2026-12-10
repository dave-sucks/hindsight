/**
 * The row carries the view (the KPIs, the conviction rationale) on every
 * stock an agent decides on; the bull and bear cases, the company and the raw log come in full, on a read by name. Fixture: CEG's held row from scripts/hero-cases/ceg-plan-stands, cut short, with every field set.
 */
import fixture from "@/lib/agent/__fixtures__/short-row-ceg-2026-09-25.json";
import { rowForModel } from "@/lib/agent/row-for-model";

type Row = Record<string, unknown>;
// Read as the migration left it (2026-11-24): its KPIs are its assumptions and what would prove it wrong.
const saved = (): Row => ({ ...fixture, kpis: [...fixture.keyAssumptions, ...fixture.invalidationConds] }) as Row;

it("the row prints these keys, in this order", () => {
  const row = rowForModel(saved(), { depth: "row" }) as Row;
  expect(Object.keys(row)).toEqual([
    // Expert review 2.1 (Dec 2): the numbers first, then the case, then the Activity.
    "stock", "id", "analyst", "situations", "price", "position", "floor_risk", "triggers", "proposal_waiting",
    "buyBlockedByFull", "heldThroughFloor", "repeat", "catalyst", "chart",
    "belief", "research", "kpis", "conviction_rationale", "said",
  ]);
});

it("a read in full adds the full-only fields, and nothing else", () => {
  const row = Object.keys(rowForModel(saved(), { depth: "row" }) as Row);
  const full = Object.keys(rowForModel(saved()) as Row);
  // The seven research sections the Writer stopped writing on 2026-11-03 are on the saved row and never sent.
  expect([...full].sort()).toEqual([...row, "playbook_checks", "supersededBy", "bull_case", "bear_case", "history"].sort());
  expect(full.filter((k) => row.includes(k))).toEqual(row);
});

it("the company line sits right under the stock line in full, and is left to the full read (2026-11-03)", () => {
  const company = "Sells widgets; revenue is subscription.";
  const row = rowForModel({ ...saved(), company }) as Row;
  expect(Object.keys(row).slice(0, 2)).toEqual(["stock", "company"]);
  expect(row.company).toBe(company);
  expect(Object.keys(rowForModel({ ...saved(), company }, { depth: "row" }) as Row)).not.toContain("company");
  // A stock written up before the Writer wrote company lines has none, and no empty key.
  expect(Object.keys(rowForModel(saved()) as Row)).not.toContain("company");
});
