/**
 * An analyst is saved one way: Create, the editor's Apply and Settings all go
 * through normalizeAnalystPatch, and a new analyst starts from
 * NEW_ANALYST_DEFAULTS. Each case is a value one door used to store that
 * another would refuse.
 *
 * Rows are production, 2026-10-30: the Catalyst Event PM ($3,000 → $8,000,
 * $16,000 in one stock, $500M–$20B), the EV Catalyst Event Trader (a stored $0
 * market-cap floor) and the Secular Compounder (16 watches, 7 holdings).
 */

const getUser = jest.fn();
jest.mock("@/lib/auth/session", () => ({ getSessionUser: async () => (await getUser())?.data?.user ?? null }));
jest.mock("@/lib/auth/account", () => ({ getAccountId: async () => "acct-1", getUserRole: async () => "OWNER" }));
jest.mock("next/cache", () => ({ revalidatePath: () => {} }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
jest.mock("@/lib/alpaca", () => ({ getLatestPricesWithMeta: async () => ({}) }));

const CATALYST = { id: "cmmmh0wxu000004js7yoyzvlf", name: "Catalyst Event PM", analystPrompt: "Buys ahead of dated catalysts.", tradeSize: 8000, maxPositionTotal: 16000 };
const EV = { id: "cmnc0ezha0000ygy7m5y0pkco", name: "EV Catalyst Event Trader", analystPrompt: "EV catalysts.", tradeSize: 2000, maxPositionTotal: 4000 };
const COMPOUNDER = { id: "cmmqxola3000004lbj7c11bfn", name: "Secular Compounder", analystPrompt: "Multi-year compounders.", tradeSize: 10000, maxPositionTotal: 20000 };
const ROWS: Record<string, object> = { [CATALYST.id]: CATALYST, [EV.id]: EV, [COMPOUNDER.id]: COMPOUNDER };
const WATCHES = ["AAPL", "ABBV", "ASML", "AVGO", "BWXT", "CRWD", "EME", "ETN", "FTNT", "GD", "ISRG", "MA", "NDAQ", "NOW", "SYK", "TRV"];
const HOLDS = ["CEG", "GEV", "MSFT", "MU", "PLTR", "V", "WST"];

const create = jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "new-analyst", ...data }));
const update = jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({ id: where.id, ...data }));
const thesisCreate = jest.fn(async ({ data }: { data: { ticker: string } }) => ({ id: `t-${data.ticker}`, ticker: data.ticker }));
const activityLine = jest.fn(async (a: { data: Record<string, unknown> }) => a.data);
jest.mock("@/lib/prisma", () => {
  const agentConfig = {
    create: (a: never) => create(a),
    update: (a: never) => update(a),
    findFirst: async ({ where }: { where: { id: string } }) => ROWS[where.id] ?? null,
  };
  const thesis = {
    findMany: async ({ where }: { where: { researchRun?: { agentConfigId?: string } } }) =>
      where.researchRun?.agentConfigId === COMPOUNDER.id ? [...WATCHES, ...HOLDS].map((ticker) => ({ ticker })) : [],
    create: (a: never) => thesisCreate(a),
  };
  const tx = { agentConfig, thesis, researchRun: { create: async () => ({ id: "seed-run" }) }, thesisUpdate: { create: (a: never) => activityLine(a), createMany: async () => ({}) } };
  return { prisma: { ...tx, $transaction: async (fn: (t: unknown) => unknown) => fn(tx) } };
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createAnalystFromBuilder, updateAnalystField, updateAnalystFromBuilder } from "@/lib/actions/analyst.actions";
import { editorPanelStart, toApplyInput, toCreateInput, toFormValues } from "@/components/analysts/builder-config";
import { ConfigPreviewRenderer } from "@/components/agent/renderers/ConfigPreviewRenderer";
import { ToolUICallbacksProvider } from "@/components/assistant-ui/tool-uis/tool-ui-shared";
import type { AgentConfigData } from "@/components/domain/agent-config-card";

beforeEach(() => {
  jest.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
});

const written = () => update.mock.calls.at(-1)?.[0].data ?? {};
const settings = async (row: { id: string }, field: string, value: unknown) => {
  await updateAnalystField(row.id, field as never, value);
  return written();
};

describe("a new analyst starts from one set of defaults", () => {
  it("the panel and Create agree: long, swing, an $8,000 trade size, 5 slots, $16,000 in one stock", async () => {
    const proposal = { name: "Drift Hunter", analystPrompt: "Post-earnings drift." } as AgentConfigData;
    expect(toFormValues(proposal)).toMatchObject({ directionBias: "LONG", tradeSize: 8000, maxOpenPositions: 5 });

    await createAnalystFromBuilder(toCreateInput(proposal));
    expect(create.mock.calls[0][0].data).toMatchObject({
      directionBias: "LONG", tradeSize: 8000, maxOpenPositions: 5,
      // Twice the trade size, written out (g-sizing-ways): 0 no longer means a hidden multiple.
      maxPositionTotal: 16000, tradingEnvironment: "PAPER", runDaysOfWeek: [1, 2, 3, 4, 5], emailAlerts: true,
    });
  });
});

describe("the money settings are saved as typed, at every door", () => {
  it("a trade size or most in one stock under $100 (a fat-fingered 0, a negative) is refused with its reason, and nothing is written", async () => {
    for (const [field, value, label] of [["tradeSize", 0, "Trade size"], ["tradeSize", 50, "Trade size"], ["maxPositionTotal", -1, "Most in one stock"], ["maxPositionTotal", 0, "Most in one stock"]] as const) {
      await expect(updateAnalystField(CATALYST.id, field, value)).rejects.toThrow(`${label} must be a dollar amount of at least $100.`);
      expect({ field, value, wrote: update.mock.calls.length }).toEqual({ field, value, wrote: 0 });
    }
  });

  it("raising the trade size above most in one stock leaves most in one stock as it is: a full buy is capped at it", async () => {
    expect(await settings(CATALYST, "tradeSize", 20000)).toEqual({ tradeSize: 20000 });
  });

  it("lowering most in one stock below the trade size leaves the trade size as it is", async () => {
    expect(await settings(CATALYST, "maxPositionTotal", 5000)).toEqual({ maxPositionTotal: 5000 });
  });
});

describe("a $0 market cap means no bound, at every door", () => {
  it("Settings", async () => {
    expect(await settings(EV, "marketCapMax", 0)).toEqual({ marketCapMax: null });
  });
  it("Apply", async () => {
    await updateAnalystFromBuilder(EV.id, toApplyInput({ marketCapMax: 0 } as AgentConfigData));
    expect(written()).toMatchObject({ marketCapMax: null });
  });
  it("Create, from the panel", async () => {
    await createAnalystFromBuilder(toCreateInput({ name: "x", analystPrompt: "x", marketCapMax: 0 } as AgentConfigData));
    expect(create.mock.calls[0][0].data).toMatchObject({ marketCapMax: null });
  });
  it("the editor can remove the Catalyst's $20B ceiling", async () => {
    const panel = editorPanelStart({ ...CATALYST, marketCapMin: 500_000_000, marketCapMax: 20_000_000_000 }, { marketCapMax: null } as AgentConfigData);
    await updateAnalystFromBuilder(CATALYST.id, toApplyInput(panel));
    expect(written()).toMatchObject({ marketCapMin: BigInt(500_000_000), marketCapMax: null });
  });
});

describe("tickers are cleaned and each saved once", () => {
  it("Apply seeds $vrt and ' VRT ' once, and nothing beside a held MSFT", async () => {
    const watchlist = [{ symbol: "$vrt", reason: "Datacenter power." }, { symbol: " VRT ", reason: "again" }, { symbol: "anet", reason: "Networking." }, { symbol: "MSFT", reason: "held" }];
    await updateAnalystFromBuilder(COMPOUNDER.id, toApplyInput({ watchlist } as AgentConfigData));
    expect(thesisCreate.mock.calls.map((c) => c[0].data.ticker)).toEqual(["VRT", "ANET"]);
  });
  it("the editor's seed line in Activity is a title, never a paragraph", async () => {
    await updateAnalystFromBuilder(COMPOUNDER.id, toApplyInput({ watchlist: [{ symbol: "VRT", reason: "Datacenter power." }] } as AgentConfigData));
    const line = activityLine.mock.calls[0][0].data;
    expect(line).toMatchObject({ type: "CREATED", summary: "Editor added VRT to watchlist (awaiting first research)" });
    // Written through writeThesisUpdate, which stores an absent paragraph as null.
    expect(line.rationale ?? null).toBeNull();
    // The reason stays on the seed itself.
    expect(thesisCreate.mock.calls[0][0].data).toMatchObject({ sourceRationale: "Datacenter power." });
    // Once, in sourceRationale: the old summary column (`snapshot`) left the schema 2026-12-02.
    expect(thesisCreate.mock.calls[0][0].data).not.toHaveProperty("snapshot");
  });
  it("Settings stores exclusions upper case, each once", async () => {
    expect(await settings(CATALYST, "exclusionList", ["tsla", "$nvda", "TSLA"])).toEqual({ exclusionList: ["TSLA", "NVDA"] });
  });
});

describe("a save never wipes or overflows a setting", () => {
  it("an empty strategy keeps the stored one, in Settings and Apply", async () => {
    await updateAnalystField(CATALYST.id, "analystPrompt", "  ");
    expect(update).not.toHaveBeenCalled();
    await updateAnalystFromBuilder(CATALYST.id, toApplyInput({ analystPrompt: "" } as AgentConfigData));
    expect(written()).not.toHaveProperty("analystPrompt");
  });
  it("slots save as typed, a whole number, 1 or more, with no top; one under 1 or not whole is refused with its reason (g-audit-leave, expert review 1.10-8)", async () => {
    for (const value of [0, -3, 2.5]) {
      await expect(updateAnalystField(CATALYST.id, "maxOpenPositions", value)).rejects.toThrow("Max positions must be a whole number, 1 or more.");
      expect({ value, wrote: update.mock.calls.length }).toEqual({ value, wrote: 0 });
    }
    expect(await settings(CATALYST, "maxOpenPositions", 25)).toEqual({ maxOpenPositions: 25 });
  });
});

describe("the editor's change list compares whole values", () => {
  const long = `${"The edge is a long base. ".repeat(12)}It buys the break.`;
  const current = { ...CATALYST, analystPrompt: long, setupIds: ["PEAD", "BASE_BREAKOUT"], sectors: ["Energy", "Health Care"], maxOpenPositions: 5, watchlist: [] };
  const list = (change: Partial<AgentConfigData>) =>
    renderToStaticMarkup(
      createElement(ToolUICallbacksProvider, { value: { currentConfig: current, onConfirmConfig: () => {} } },
        createElement(ConfigPreviewRenderer, { result: { ok: true, ui: "config-preview", summary: "", data: { name: CATALYST.name, analystPrompt: long, ...change }, sources: [] }, loading: false })),
    );
  it("a strategy that differs past its first 140 characters has a row, at the passage that differs", () => {
    const html = list({ analystPrompt: long.replace("the break.", "the second day.") });
    for (const said of ["1 of 1 selected", "It buys the break.", "It buys the second day."]) expect(html).toContain(said);
  });
  it("the setups in another order are a change, since the first is the signature; the sectors are not", () => {
    expect(list({ setupIds: ["BASE_BREAKOUT", "PEAD"] })).toContain("1 of 1 selected");
    expect(list({ sectors: ["Health Care", "Energy"], analystPrompt: `${long}\n` })).toContain("No changes detected.");
  });
});

it("the editor's change list shows no row for money or a direction the proposal leaves out", () => {
  const current = { ...CATALYST, directionBias: "LONG", maxOpenPositions: 5, watchlist: [] };
  const proposal = { name: CATALYST.name, analystPrompt: CATALYST.analystPrompt, maxOpenPositions: 5 } as AgentConfigData;
  const html = renderToStaticMarkup(
    createElement(ToolUICallbacksProvider, { value: { currentConfig: current, onConfirmConfig: () => {} } },
      createElement(ConfigPreviewRenderer, { result: { ok: true, ui: "config-preview", summary: "", data: proposal, sources: [] }, loading: false })),
  );
  for (const label of ["Direction", "Min Position Size", "Max Position Size"]) expect({ label, shown: html.includes(label) }).toMatchObject({ shown: false });
});
