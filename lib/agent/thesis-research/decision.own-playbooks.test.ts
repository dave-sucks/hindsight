import { asSchema } from "ai";
import { submitThesisInput } from "./decision";

/** Expert review F3, g-writer-playbook-list: the save offers the analyst's own playbooks, and names them when another is sent. */
const enumOf = (s: ReturnType<typeof submitThesisInput>) =>
  ((asSchema(s).jsonSchema as { properties: { setup_id: { enum?: string[] } } }).properties.setup_id.enum ?? []);
const parse = async (s: ReturnType<typeof submitThesisInput>, setup_id: string) =>
  asSchema(s).validate!({ direction: "LONG", rationale: "Why.", setup_id });

describe("the Writer's save takes only its analyst's playbooks", () => {
  it("offers its own, NONE too on a holding, and the whole catalog when none is set", () => {
    expect(enumOf(submitThesisInput(false, ["PRE_CATALYST"]))).toEqual(["PRE_CATALYST"]);
    expect(enumOf(submitThesisInput(true, ["PRE_CATALYST"]))).toEqual(["PRE_CATALYST", "NONE"]);
    expect(enumOf(submitThesisInput(false, [])).length).toBeGreaterThan(5);
    // A name the catalog doesn't have is dropped, never offered.
    expect(enumOf(submitThesisInput(false, ["PRE_CATALYST", "NOT_A_PLAYBOOK"]))).toEqual(["PRE_CATALYST"]);
  });

  it("takes its own and refuses another, naming its own", async () => {
    const s = submitThesisInput(false, ["COMPOUNDER_ACCUMULATION"]);
    expect((await parse(s, "COMPOUNDER_ACCUMULATION")).success).toBe(true);
    const r = await parse(s, "MA_PULLBACK");
    expect(r.success).toBe(false);
    expect(String((r as { error: Error }).error.message)).toContain("Your analyst's playbooks are COMPOUNDER_ACCUMULATION, the owner's Playbooks setting on the analyst; name one of them.");
  });

  it("keeps the field's description", () => {
    const d = (s: ReturnType<typeof submitThesisInput>) => (asSchema(s).jsonSchema as { properties: { setup_id: { description?: string } } }).properties.setup_id.description;
    expect(d(submitThesisInput(false, ["PRE_CATALYST"]))).toBe(d(submitThesisInput(false)));
    expect(d(submitThesisInput(true, ["PRE_CATALYST"]))).toBe(d(submitThesisInput(true)));
  });
});
