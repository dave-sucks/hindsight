/**
 * A look's write_note requires its verdict, one of the four, in the schema the run is sent.
 *
 * Dec 14–18, 2026: five trigger runs (LUXE, ORCL, WOR, AAON, MU) sent their closing note with no verdict. The schema
 * had it optional, the tool refused the note (review_not_ended) and the run sent it again, one request of 28k–36k
 * input tokens each time. Required in the schema, the model fills it the first time; the refusal stays for a caller
 * that skips the schema. Other callers' schemas are as before.
 */
import { generateText, stepCountIs, tool, zodSchema, type ToolSet } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import type { z } from "zod";
import { replayTool, thesisRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { registerDatabase } from "@/lib/replay/replay";

const runStock = { ticker: "AAON", thesisId: "t-aaon", triggerId: "trg-1" };
const CALLERS = {
  "the morning run": { runMode: "MORNING_PLAN", analystId: REPLAY_ANALYST_ID },
  "a trigger run": { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock },
  "an Auto trade's write-up": { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock, afterAutoTrade: true },
  "the Portfolio Manager": { runMode: "PORTFOLIO_MANAGER", analystId: null },
  "the chat": { runMode: "PRINCIPAL_CHAT" },
} as const;

/** The real tool's schema for a caller, built without a database. */
async function schemaFor(ctx: object): Promise<z.ZodTypeAny> {
  let schema: z.ZodTypeAny | undefined;
  let end: () => void = () => {};
  try {
    await jest.isolateModulesAsync(async () => {
      end = registerDatabase({}).end;
      const { writeNoteTool } = await import("./write-note");
      schema = (writeNoteTool({ runId: "r", userId: "u", accountId: "a", ...ctx } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
    });
  } finally {
    end();
  }
  return schema!;
}
const json = async (ctx: object) => zodSchema((await schemaFor(ctx)) as never).jsonSchema as { required?: string[]; properties: Record<string, { enum?: string[] }> };

const NOTE = "AAON's report held up: backlog grew and the data-center line is still sold out, so the case stands as written.";

describe("write_note's verdict, as each caller is sent it", () => {
  it.each(["the morning run", "a trigger run"] as const)("%s (a look): verdict is required, one of the four", async (who) => {
    const s = await json(CALLERS[who]);
    expect(s.required).toContain("verdict");
    expect(s.properties.verdict.enum).toEqual(["STRONGER", "UNCHANGED", "WEAKER", "BROKEN"]);
  });

  it("an Auto trade's write-up and the Portfolio Manager have no verdict; the chat has none", async () => {
    for (const who of ["an Auto trade's write-up", "the Portfolio Manager", "the chat"] as const) {
      expect((await json(CALLERS[who])).properties.verdict).toBeUndefined();
    }
  });
});

describe("a trigger run's closing note, through the SDK", () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
  const seed = () => ({ thesis: [thesisRow({ id: "t-aaon", ticker: "AAON", status: "HOLDING", direction: "LONG", conviction: "MEDIUM", outlook: "BULLISH" })] });
  const notes = (db: { store: Record<string, Row[]> }) => ((db.store.thesisUpdate ?? []) as Row[]).filter((u) => u.rationale);

  /** One call to write_note, parsed by the trigger run's schema and handed to the real tool. */
  async function send(input: Record<string, unknown>) {
    let turn = 0;
    const model = new MockLanguageModelV3({
      doGenerate: async () =>
        turn++ === 0
          ? { content: [{ type: "tool-call", toolCallId: "c1", toolName: "write_note", input: JSON.stringify(input) }], finishReason: { unified: "tool-calls", raw: undefined }, usage, warnings: [] }
          : { content: [{ type: "text", text: "done" }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] },
    } as never);
    const saved: Array<Awaited<ReturnType<typeof replayTool>>> = [];
    const tools = {
      write_note: tool({
        inputSchema: (await schemaFor(CALLERS["a trigger run"])) as never,
        execute: async (args: Record<string, unknown>) => {
          const r = await replayTool("write-note", "writeNoteTool", { seed: seed(), ctx: CALLERS["a trigger run"], args });
          saved.push(r);
          return r.result;
        },
      }),
    };
    const out = await generateText({ model, prompt: "review", tools: tools as ToolSet, stopWhen: stepCountIs(2) });
    const errors = out.steps.flatMap((x) => x.content.filter((p) => p.type === "tool-error"));
    return { saved, errors };
  }

  it("with its verdict, the note is saved with it", async () => {
    const { saved, errors } = await send({ note: NOTE, verdict: "UNCHANGED" });
    expect(errors).toEqual([]);
    expect(notes(saved[0].db)[0]).toMatchObject({ thesisId: "t-aaon", rationale: NOTE, verdict: "UNCHANGED" });
  });

  it("without one, the schema sends it back before the tool runs, and nothing is written", async () => {
    const { saved, errors } = await send({ note: NOTE });
    expect(saved).toEqual([]);
    expect(errors).toHaveLength(1);
  });

  it("a caller that skips the schema is still refused with what to send", async () => {
    const r = await replayTool("write-note", "writeNoteTool", { seed: seed(), ctx: CALLERS["a trigger run"], args: { note: NOTE } });
    expect(r.result.data).toMatchObject({ ok: false, error: "review_not_ended" });
    expect(notes(r.db)).toEqual([]);
  });
});
