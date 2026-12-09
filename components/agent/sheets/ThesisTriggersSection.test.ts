jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: jest.fn() }) }));

import { INHERITED_SHOWN, rowShown } from "./ThesisTriggersSection";
import type { Trigger } from "@/lib/types/thesis-sheet";

const own = (id: string) => ({ id, action: "REVIEW", inherited: false }) as unknown as Trigger;
const inherited = (id: string) => ({ id, action: "REVIEW", inherited: true }) as unknown as Trigger;

// CSCO's Review row, Dec 4: 2 of its own, then 11 its analyst and the account give it.
describe("a trigger row: every one of the stock's own, then 2 inherited, then +N more", () => {
  const row = [own("a"), own("b"), ...Array.from({ length: 11 }, (_, i) => inherited(`i${i}`))];

  it("shows the stock's own and the first two inherited; the rest wait behind +9 more", () => {
    const { shown, hidden } = rowShown(row, false);
    expect(INHERITED_SHOWN).toBe(2);
    expect(shown.map((t) => t.id)).toEqual(["a", "b", "i0", "i1"]);
    expect(hidden).toBe(9);
  });

  it("opened, it shows them all", () => {
    expect(rowShown(row, true)).toEqual({ shown: row, hidden: 0 });
  });

  it("the stock's own triggers are never hidden, and leads the row", () => {
    const mixed = [inherited("x"), own("a"), inherited("y"), inherited("z"), own("b")];
    expect(rowShown(mixed, false)).toEqual({ shown: [own("a"), own("b"), inherited("x"), inherited("y")], hidden: 1 });
  });

  it("an inherited rule that fired is never behind +N more", () => {
    const row = [inherited("x"), inherited("y"), inherited("z"), inherited("w")];
    expect(rowShown(row, false, { z: true })).toEqual({ shown: [inherited("z"), inherited("x")], hidden: 2 });
    expect(rowShown(row, false, { z: true, w: true, y: true }).shown.slice(0, 3)).toEqual([inherited("y"), inherited("z"), inherited("w")]);
  });

  it("two inherited or fewer: no +N more", () => {
    expect(rowShown([own("a"), inherited("x"), inherited("y")], false).hidden).toBe(0);
    expect(rowShown([inherited("x")], false)).toEqual({ shown: [inherited("x")], hidden: 0 });
  });
});
