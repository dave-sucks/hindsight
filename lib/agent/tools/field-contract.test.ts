/**
 * field-contract.test.ts — the tools are held to the field contract.
 *
 * For every write tool, in every mode that offers it, the tool is built with
 * that mode's context and its real schema is read back through the SDK's
 * converter (the wire the model sees). Then:
 *   - every field has a row in the registry (a new field cannot ship
 *     unclassified);
 *   - a COMPUTED field is absent from a run's schema;
 *   - a CHOSEN field is a closed set on the wire;
 *   - every JUDGED field's rule is stated in that mode's prompt.
 * The prompts are built with the same sample inputs the prompt tests use.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));

import { zodSchema } from "ai";
import * as tools from "@/lib/agent/tools";
import { MODES } from "@/lib/agent/modes";
import { SAMPLE_PROMPTS as PROMPTS } from "@/lib/agent/__fixtures__/sample-prompts";
import { FIELD_CONTRACT, MODE_PROMPTS, RULES, WRITE_TOOL_EXPORTS, type FieldContract } from "./field-contract";
import { suggestConfigFor } from "./suggest-config";

type JsonSchema = { properties?: Record<string, Record<string, unknown>>; required?: string[] };

const ctxFor = (runMode: string) => ({
  runId: "contract", userId: "u", accountId: "a", analystId: "an", runMode, runEnvironment: "PAPER" as const,
  groupId: (p: string) => p, tradeSize: 10000, maxPositionTotal: 20000, maxOpenPositions: 6,
});

function wireOf(toolName: string, runMode: string): JsonSchema {
  const factory = (tools as Record<string, unknown>)[WRITE_TOOL_EXPORTS[toolName]] as (c: unknown) => { inputSchema: unknown };
  expect(typeof factory).toBe("function");
  return zodSchema(factory(ctxFor(runMode)).inputSchema as never).jsonSchema as JsonSchema;
}

/** A closed set on the wire: enum, const, boolean, or a union of those (with null allowed). */
function isClosedSet(p: Record<string, unknown>): boolean {
  if (p.enum || p.const !== undefined || p.type === "boolean") return true;
  const branches = (p.anyOf ?? p.oneOf) as Array<Record<string, unknown>> | undefined;
  if (branches) return branches.every((b) => b.type === "null" || isClosedSet(b));
  if (Array.isArray(p.type)) return (p.type as string[]).every((t) => t === "boolean" || t === "null");
  return false;
}

const offered = (mode: string): string[] => {
  const list = (MODES as Record<string, { toolAllowlist?: readonly string[] }>)[mode]?.toolAllowlist ?? [];
  return Object.keys(WRITE_TOOL_EXPORTS).filter((t) => list.includes(t));
};

describe("the field contract — every field on every write tool, in every mode", () => {
  for (const { mode, runMode, prompt } of MODE_PROMPTS) {
    for (const toolName of offered(mode)) {
      describe(`${toolName} in ${mode}`, () => {
        const wire = wireOf(toolName, runMode);
        const props = wire.properties ?? {};
        const rows = new Map(FIELD_CONTRACT[toolName].map((r) => [r.field, r]));

        it("every field the model can pass has a row in the registry", () => {
          const missing = Object.keys(props).filter((k) => !rows.has(k));
          expect(missing).toEqual([]);
        });

        it("a COMPUTED field is not in a run's schema", () => {
          const leaked = [...rows.values()]
            .filter((r) => r.kind === "COMPUTED" && k(props, r.field) && !(r.principalOnly && runMode === "PRINCIPAL_CHAT"))
            .map((r) => r.field);
          expect(leaked).toEqual([]);
        });

        it("a CHOSEN field is a closed set on the wire", () => {
          const open = Object.keys(props).filter((f) => rows.get(f)?.kind === "CHOSEN" && !isClosedSet(props[f]));
          expect(open).toEqual([]);
        });

        it("every JUDGED field's rule is stated in this mode's prompt", () => {
          const text = PROMPTS[prompt]();
          const unstated = Object.keys(props)
            .map((f) => rows.get(f))
            .filter((r): r is FieldContract => r?.kind === "JUDGED" && r.rule != null)
            .map((r) => ({ field: r.field, rule: r.rule!, marker: RULES[r.rule!].markers[prompt] }))
            .filter(({ marker }) => marker != null && !text.includes(marker))
            .map(({ field, rule, marker }) => `${field}: ${rule} — the ${prompt} prompt does not say "${marker}"`);
          expect(unstated).toEqual([]);
        });
      });
    }
  }

  describe("submit_thesis in the writer", () => {
    it("every JUDGED field's rule is stated in the writer's prompt", () => {
      const text = PROMPTS.writer();
      const unstated = FIELD_CONTRACT.submit_thesis
        .filter((r) => r.kind === "JUDGED" && r.rule != null)
        .map((r) => ({ field: r.field, marker: RULES[r.rule!].markers.writer }))
        .filter(({ marker }) => marker != null && !text.includes(marker))
        .map(({ field, marker }) => `${field}: the writer prompt does not say "${marker}"`);
      expect(unstated).toEqual([]);
    });
  });

  // The builder makes an analyst and the editor changes one; neither types
  // the direction, and only the editor carries the money, on the owner's words.
  describe("suggest_config in the builder and the editor", () => {
    const rows = new Map(FIELD_CONTRACT.suggest_config.map((r) => [r.field, r]));
    for (const mode of ["builder", "editor"] as const) {
      const props = (zodSchema(suggestConfigFor(mode).inputSchema as never).jsonSchema as JsonSchema).properties ?? {};

      it(`${mode}: every field the model can pass has a row in the registry`, () => {
        expect(Object.keys(props).filter((f) => !rows.has(f))).toEqual([]);
      });

      it(`${mode}: a COMPUTED field is not in its schema${mode === "editor" ? ", but the owner's money" : ""}`, () => {
        const leaked = [...rows.values()].filter((r) => r.kind === "COMPUTED" && k(props, r.field) && !(r.principalOnly && mode === "editor"));
        expect(leaked.map((r) => r.field)).toEqual([]);
      });

      it(`${mode}: a CHOSEN field is a closed set on the wire`, () => {
        const closed = (p: Record<string, unknown>) => isClosedSet(p) || (p.type === "array" && isClosedSet(p.items as Record<string, unknown>));
        expect(Object.keys(props).filter((f) => rows.get(f)?.kind === "CHOSEN" && !closed(props[f]))).toEqual([]);
      });
    }

    it("the editor can remove a market-cap bound: null is on the wire, as anyOf", () => {
      const props = (zodSchema(suggestConfigFor("editor").inputSchema as never).jsonSchema as JsonSchema).properties ?? {};
      for (const f of ["marketCapMin", "marketCapMax"]) {
        expect(props[f]).not.toHaveProperty("oneOf");
        expect(props[f].anyOf).toContainEqual({ type: "null" });
      }
    });
  });

  // A read's filters: each has its row, and a chosen one is a closed list (docs/plans/TOOLS.md, PR 1).
  describe("list_proposals", () => {
    const rows = new Map(FIELD_CONTRACT.list_proposals.map((r) => [r.field, r]));
    const props = (zodSchema(tools.listProposals(ctxFor("PORTFOLIO_MANAGER") as never).inputSchema as never).jsonSchema as JsonSchema).properties ?? {};

    it("every field the model can pass has a row in the registry", () => {
      expect(Object.keys(props).filter((f) => !rows.has(f))).toEqual([]);
    });

    it("a CHOSEN field is a closed set on the wire", () => {
      expect(Object.keys(props).filter((f) => rows.get(f)?.kind === "CHOSEN" && !isClosedSet(props[f]))).toEqual([]);
    });
  });

  // One schema for every agent (docs/plans/TOOLS.md §3, PR 2): each field has its row, a chosen one is a closed list.
  describe("get_theses", () => {
    const rows = new Map(FIELD_CONTRACT.get_theses.map((r) => [r.field, r]));
    const closed = (p: Record<string, unknown>) => isClosedSet(p) || (p.type === "array" && isClosedSet(p.items as Record<string, unknown>));
    for (const mode of ["MORNING_PLAN", "PORTFOLIO_MANAGER", "PRINCIPAL_CHAT"] as const) {
      const props = (zodSchema(tools.getTheses(ctxFor(mode) as never).inputSchema as never).jsonSchema as JsonSchema).properties ?? {};
      it(`${mode}: every field the model can pass has a row, and a CHOSEN one is a closed set`, () => {
        expect(Object.keys(props).filter((f) => !rows.has(f))).toEqual([]);
        expect(Object.keys(props).filter((f) => rows.get(f)?.kind === "CHOSEN" && !closed(props[f]))).toEqual([]);
      });
    }
  });

  // The research reads (docs/plans/TOOLS.md PR 3): each field has its row, a list is an array on the wire
  // and never a union with one value (#771), and a chosen one is a closed set.
  for (const [toolName, factory] of [["get_stock_data", tools.getStockData], ["get_sec_filings", tools.getSecFilings]] as const) {
    describe(toolName, () => {
      const rows = new Map(FIELD_CONTRACT[toolName].map((r) => [r.field, r]));
      const props = (zodSchema(factory(ctxFor("PRINCIPAL_CHAT") as never).inputSchema as never).jsonSchema as JsonSchema).properties ?? {};
      it("every field the model can pass has a row, and a CHOSEN one is a closed set", () => {
        expect(Object.keys(props).filter((f) => !rows.has(f))).toEqual([]);
        expect(Object.keys(props).filter((f) => rows.get(f)?.kind === "CHOSEN" && !isClosedSet(props[f]))).toEqual([]);
      });
      it("its stocks are one array: no single-value field beside it, no union", () => {
        const list = toolName === "get_stock_data" ? "tickers" : "symbols";
        expect(props[list]).toMatchObject({ type: "array", items: { type: "string" } });
        expect(props[list]).not.toHaveProperty("anyOf");
        expect(props[list]).not.toHaveProperty("oneOf");
        expect(Object.keys(props)).not.toContain(toolName === "get_stock_data" ? "ticker" : "symbol");
      });
    });
  }

  // The screen (docs/plans/TOOLS.md PR 4): each field has its row, and a chosen one is a closed set (a list of one).
  describe("screen_stocks", () => {
    const rows = new Map(FIELD_CONTRACT.screen_stocks.map((r) => [r.field, r]));
    const closed = (p: Record<string, unknown>) => isClosedSet(p) || (p.type === "array" && isClosedSet(p.items as Record<string, unknown>));
    const props = (zodSchema(tools.screenStocks(ctxFor("PORTFOLIO_MANAGER") as never).inputSchema as never).jsonSchema as JsonSchema).properties ?? {};
    it("every field the model can pass has a row, and a CHOSEN one is a closed set", () => {
      expect(Object.keys(props).filter((f) => !rows.has(f))).toEqual([]);
      expect(Object.keys(props).filter((f) => rows.get(f)?.kind === "CHOSEN" && !closed(props[f]))).toEqual([]);
    });
  });

  // A rule offered in a mode no longer has to be restated in that mode's
  // prompt: the tool's refusal carries it (step 3 of
  // docs/plans/AGENT_ARCHITECTURE.md). A marker a prompt does declare must
  // still be there — that is the test above.
});

function k(props: Record<string, unknown>, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(props, field);
}
