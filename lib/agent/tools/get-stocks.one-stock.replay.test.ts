/**
 * get_stocks on a run about one stock (the run's stock set: a trigger run, its Auto write-up, After the buy) is sent
 * the read by ticker or id at a depth, not the screen's filters, sorts and column list.
 *
 * Dec 19, 2026: since its reads moved up front (Dec 17), the trigger run called get_stocks 0 times in 14 runs, yet
 * every request carried its 9.3k characters, the screen's most of them. The agents that screen (the morning run, the
 * chat, the managers) are sent it whole, as before.
 */
import { zodSchema } from "ai";
import type { z } from "zod";
import { THESIS_STATUSES } from "@/lib/thesis-status";
import { registerDatabase } from "@/lib/replay/replay";

const runStock = { ticker: "MU", thesisId: "t-mu", triggerId: "trg-1" };
const CALLERS = {
  "a trigger run": { runMode: "INTRADAY_TACTICAL", analystId: "an", runStock },
  "After the buy": { runMode: "AFTER_BUY", analystId: "an", runStock: { ...runStock, triggerId: "" } },
  "the morning run": { runMode: "MORNING_PLAN", analystId: "an" },
  "the Portfolio Manager": { runMode: "PORTFOLIO_MANAGER", analystId: null },
  "the chat": { runMode: "PRINCIPAL_CHAT" },
} as const;

/** The real tool as a caller is sent it, built without a database. */
async function sent(ctx: object): Promise<{ description: string; schema: z.ZodTypeAny; json: { properties: Record<string, unknown> } }> {
  let built: { description: string; inputSchema: z.ZodTypeAny } | undefined;
  let end: () => void = () => {};
  try {
    await jest.isolateModulesAsync(async () => {
      end = registerDatabase({}).end;
      const { getStocks } = await import("./get-stocks");
      built = getStocks({ runId: "r", userId: "u", accountId: "a", ...ctx } as never) as unknown as typeof built;
    });
  } finally {
    end();
  }
  return { description: built!.description, schema: built!.inputSchema, json: zodSchema(built!.inputSchema as never).jsonSchema as { properties: Record<string, unknown> } };
}

const SCREEN = ["filters", "trends", "sectors", "industry_groups", "industries", "reports_within_days", "events_within_days", "analyst_universe", "exclude", "ours", "sort_by", "sort", "limit", "analyst", "playbook", "situation"];

describe("get_stocks on a run about one stock", () => {
  it.each(["a trigger run", "After the buy"] as const)("%s: reads by ticker or id at a depth, and no screen", async (who) => {
    const { json, description } = await sent(CALLERS[who]);
    expect(Object.keys(json.properties).sort()).toEqual(["detail", "ids", "note_ids", "since", "status", "tickers"]);
    expect(description).not.toContain("Columns");
    expect(description).not.toContain("filters");
    expect(description).toContain("by ticker or thesis id");
  });

  it("its up-front read, and a peer read in full, parse as sent", async () => {
    const { schema } = await sent(CALLERS["a trigger run"]);
    expect(schema.parse({ ids: ["t-mu"], status: [...THESIS_STATUSES], detail: "full" })).toEqual({ ids: ["t-mu"], status: [...THESIS_STATUSES], detail: "full" });
    expect(schema.parse({ tickers: ["SNDK", "WDC"], detail: "full" })).toEqual({ tickers: ["SNDK", "WDC"], detail: "full" });
  });

  it("the trigger run's get_stocks is under 40% of the size it was", async () => {
    const size = (s: Awaited<ReturnType<typeof sent>>) => s.description.length + JSON.stringify(s.json).length;
    expect(size(await sent(CALLERS["a trigger run"]))).toBeLessThan(0.4 * size(await sent(CALLERS["the morning run"])));
  });
});

describe("get_stocks on the agents that screen, as before", () => {
  it.each(["the morning run", "the Portfolio Manager", "the chat"] as const)("%s: every screen field and the column list", async (who) => {
    const { json, description } = await sent(CALLERS[who]);
    for (const field of SCREEN) expect(json.properties).toHaveProperty(field);
    expect(description).toContain("Columns (pts = points vs the S&P)");
  });
});
