/**
 * Settings → Playbook shows every field of a playbook (Dave, Dec 9). The sheet's list of the fields it draws (SHOWN)
 * is checked against the types: a key added to PlaybookWords, Setup, Template or FloorLine fails here, at compile time
 * and at run time, until the sheet draws it.
 */
// The sheet pulls in the markdown renderer and its save action; neither is what this test reads.
jest.mock("@/components/ui/markdown", () => ({}));
jest.mock("@/lib/actions/playbook-settings.actions", () => ({}));
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { inWords, SHOWN } from "./PlaybookSetupsForm";
import { pillParts, sentenceOf } from "@/lib/agent/triggers/condition";
import { SETUPS, type FloorLine, type PlaybookWords, type Setup } from "@/lib/agent/knowledge/setups";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

describe("Settings → Playbook shows every field of a playbook", () => {
  it("each type has exactly the keys the sheet draws", () => {
    const words: Same<(typeof SHOWN.words)[number], keyof PlaybookWords> = true;
    const setup: Same<(typeof SHOWN.setup)[number], keyof Setup> = true;
    const template: Same<(typeof SHOWN.template)[number], keyof Template> = true;
    const floorLine: Same<(typeof SHOWN.floorLine)[number], keyof FloorLine> = true;
    expect([words, setup, template, floorLine]).toEqual([true, true, true, true]);
  });

  it("no playbook in the catalog carries a key the sheet doesn't draw", () => {
    const off = (keys: string[], shown: readonly string[]) => keys.filter((k) => !shown.includes(k));
    for (const s of SETUPS) {
      expect([s.id, off(Object.keys(s), SHOWN.setup), off(Object.keys(s.words), SHOWN.words)]).toEqual([s.id, [], []]);
      for (const t of s.triggers) {
        expect([s.id, off(Object.keys(t), SHOWN.template)]).toEqual([s.id, []]);
        if (t.floor) expect([s.id, off(Object.keys(t.floor), SHOWN.floorLine)]).toEqual([s.id, []]);
      }
    }
  });
});

describe("the sheet says a trigger in words, never a chart key (ER-104)", () => {
  it("every catalog trigger's pill and sentence name its levels", () => {
    for (const s of SETUPS) {
      for (const t of s.triggers) {
        const w = inWords(t.predicate);
        const pill = pillParts(w).map((p) => `${p.label} ${p.value ?? ""}`).join(" ");
        expect([s.id, pill.match(/\{[A-Za-z0-9]+\}/g)]).toEqual([s.id, null]);
        expect([s.id, sentenceOf({ action: t.action, predicate: w }).match(/\{[A-Za-z0-9]+\}/g)]).toEqual([s.id, null]);
      }
    }
  });

  it("the breakout's buy reads the base's high and the chase limit", () => {
    const t = SETUPS.find((s) => s.id === "BASE_BREAKOUT")!.triggers.find((x) => x.action === "ENTER")!;
    expect(sentenceOf({ action: t.action, predicate: inWords(t.predicate) })).toMatch(/the base's high.*the chase limit/);
  });
});
