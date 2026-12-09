/**
 * A playbook in plain words, everywhere an agent reads one: the playbooks
 * block (the Writer, a trigger run on a watch's review), the analyst's
 * playbook lines, a stock's playbook checks, and read_knowledge_library. No
 * data-model path (`chart.base.pivot`, `Thesis.catalystDate`), no ticket id,
 * no section of a document the agent never sees, no JSON, and a key
 * (`{pivot}`) only on a trigger's line and the line saying where each comes from.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/knowledge/load-setup-overrides", () => ({ loadSetupOverrides: async () => ({}) }));
jest.mock("@/lib/agent/knowledge/load-playbook", () => {
  const { playbookTemplates } = jest.requireActual("@/lib/agent/knowledge/playbooks");
  return { loadPlaybook: async (_a: string, id: string) => playbookTemplates(null, id), loadPlaybooks: async () => (id: string) => playbookTemplates(null, id) };
});
import { SETUPS } from "./setups";
import { playbooksBlock, playbookText, playbookTemplates } from "./playbooks";
import { setupChecklist } from "./setup-checklist";
import { readKnowledgeLibrary } from "@/lib/agent/tools/read-knowledge-library";
import { createToolContext } from "@/lib/agent/tool-context";

const NOT_PLAIN = [/\b(chart|Thesis|Position|setup)\.[a-z]/, /DAV-\d+/, /\bPart [A-Z]\d?\b/, /\bruling \d\b/];
// A trigger's line, by its reference; a watching playbook's way in, whose buy is the trade playbook's line (expert review 1.16-6); the keys' line.
const keyed = (line: string) => /^- [WH]\d+ · /.test(line.trimStart()) || /^- .+, onto .+ \([A-Z_0-9]+\): .* Its buy: /.test(line.trimStart()) || line.trimStart().startsWith("Where each key comes from");
const problems = (text: string) =>
  text.split("\n").flatMap((line) => [
    ...NOT_PLAIN.filter((re) => re.test(line)).map((re) => `${re}: ${line.trim().slice(0, 120)}`),
    ...(/"watch":|"predicate":/.test(line) ? [`JSON: ${line.trim().slice(0, 120)}`] : []),
    ...(!keyed(line) && /\{[a-zA-Z0-9]+\}/.test(line) ? [`a key off a trigger's line: ${line.trim().slice(0, 120)}`] : []),
  ]);

describe("a playbook in plain words, everywhere an agent reads one", () => {
  it("the playbooks block the Writer and a trigger run read", () => {
    expect(problems(playbooksBlock(SETUPS, (id) => playbookTemplates(null, id)))).toEqual([]);
  });

  it("each playbook's one text, and its row's checks", () => {
    for (const s of SETUPS) {
      expect(problems(playbookText(s, playbookTemplates(null, s.id)))).toEqual([]);
      expect(problems((setupChecklist(s.id, { templates: playbookTemplates(null, s.id) })?.lines ?? []).join("\n"))).toEqual([]);
    }
  });

  it("read_knowledge_library's playbook, every one", async () => {
    const tool = readKnowledgeLibrary(createToolContext({ runId: "t", userId: "u" } as never)) as unknown as { execute: (a: unknown, o: unknown) => Promise<{ data: { content: string } }> };
    for (const s of SETUPS) {
      const r = await tool.execute({ topic: "setup", id: s.id }, { toolCallId: "t", messages: [] });
      expect([s.id, problems(r.data.content)]).toEqual([s.id, []]);
    }
  });
});
