/**
 * place-trade.test.ts — regression guard for the deleted staleness gate.
 *
 * Pre-P1-1, place_trade carried a Layer-1 gate that refused entries on
 * WATCHING/PROMOTED theses when `classifyResearchAge(researchUpdatedAt)`
 * came back stale or missing (lib/agent/tools/place-trade.ts:160-243,
 * before the delete). The gate was the wrong layer — staleness is a
 * judgment call that belongs to the REVIEW flow, not a tool-level
 * refusal at execution time. See docs/plans/REVIEW_REFRESH_CADENCE.md.
 *
 * These tests assert the gate is gone: with a thesis whose research
 * would have failed the old gate, place_trade now advances past the
 * former gate site to subsequent guardrails (Guardrail 3 target/stop
 * shape) and ultimately to Alpaca submission. The failure modes the
 * tests observe are the LATER guardrails, never a "research is stale"
 * rejection.
 */

const mockThesisFindUnique = jest.fn();
const mockPositionFindFirst = jest.fn();
const mockPositionCreate = jest.fn();
const mockOrderCreate = jest.fn();
const mockOrderUpdate = jest.fn().mockResolvedValue({});
const mockPositionEventCreate = jest.fn().mockResolvedValue({});
const mockTradeDecisionCreate = jest.fn().mockResolvedValue({});
const mockRunEventCreate = jest.fn().mockResolvedValue({});
const mockTransaction = jest.fn();

const mockAgentConfigFindUnique = jest.fn();
const mockAgentConfigFindFirst = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    thesis: { findUnique: mockThesisFindUnique, findFirst: jest.fn(async () => null) },
    position: {
      findFirst: mockPositionFindFirst,
      create: mockPositionCreate,
    },
    order: { create: mockOrderCreate, update: mockOrderUpdate, findMany: jest.fn().mockResolvedValue([]) },
    positionEvent: { create: mockPositionEventCreate },
    tradeDecision: { create: mockTradeDecisionCreate },
    runEvent: { create: mockRunEventCreate },
    agentConfig: {
      findUnique: mockAgentConfigFindUnique,
      findFirst: mockAgentConfigFindFirst,
    },
    // No account row: "stop when buying" reads as off.
    account: { findUnique: jest.fn(async () => null) },
    $transaction: mockTransaction,
  },
}));

const mockPlaceMarketOrder = jest.fn();
const mockGetOrder = jest.fn();
const mockGetLatestPrice = jest.fn();
const mockGetAccount = jest.fn();

// The account-wide book (open risk, regime) is read live in production; here
// it is unreadable, so only the sizing line rides on the proposal.
jest.mock("@/lib/agent/load-account-risk", () => ({
  loadAccountRisk: jest.fn().mockResolvedValue({ equity: null, holdings: [], open: null, regime: null }),
}));

// No stored keys: the account's cash is read on the default keys (getAccount below).
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn(async () => null) }));

jest.mock("@/lib/alpaca", () => ({
  placeMarketOrder: mockPlaceMarketOrder,
  getOrder: mockGetOrder,
  getLatestPrice: mockGetLatestPrice,
  getAccount: mockGetAccount,
}));

jest.mock("@/lib/email", () => ({
  sendEmail: jest.fn().mockResolvedValue(undefined),
  getUserEmail: jest.fn().mockResolvedValue(null),
}));

jest.mock("@/lib/emails/recipients", () => ({
  getEmailRecipients: jest.fn().mockResolvedValue([]),
}));

jest.mock("@/lib/emails/trade-opened", () => ({
  tradeOpenedHtml: jest.fn().mockReturnValue("<html />"),
}));

jest.mock("@/lib/email-suppression", () => ({
  isInsideMorningBatch: jest.fn().mockReturnValue(false),
}));

const mockMaybeAwaitApproval = jest.fn();
jest.mock("@/lib/proposals/maybe-await-approval", () => ({
  maybeAwaitApproval: (args: unknown) => mockMaybeAwaitApproval(args),
  awaitingApprovalEnvelope: (args: { ticker: string }) => ({
    fillStatus: "AWAITING_APPROVAL" as const,
    awaitingApproval: { ticker: args.ticker },
  }),
}));

import { planTriggers } from "@/lib/replay/rows";
import { placeTrade } from "./place-trade";
import type { ToolContext } from "@/lib/agent/tool-context";

function makeCtx(overrides: Partial<ToolContext> = {}): ToolContext {
  return {
    runId: "run_test_1",
    userId: "user_1",
    accountId: "account_1",
    analystId: "analyst_1",
    groupId: (phase: string) => phase,
    maxOpenPositions: null,
    // Every door passes the analyst's two settings (analystToolSettings); a test that means "none" says so.
    tradeSize: 5000,
    maxPositionTotal: 30000,
    runEnvironment: "PAPER",
    ...overrides,
  } as ToolContext;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function makeTool(ctx: ToolContext): { execute: (args: any) => Promise<any> } {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return placeTrade(ctx) as unknown as { execute: (args: any) => Promise<any> };
}

describe("place_trade — staleness gate removed (P1-1)", () => {
  beforeEach(() => {
    mockThesisFindUnique.mockReset();
    mockPositionFindFirst.mockReset();
    mockPositionCreate.mockReset();
    mockOrderCreate.mockReset();
    mockTransaction.mockReset();
    mockPlaceMarketOrder.mockReset();
    mockGetOrder.mockReset();
    mockGetLatestPrice.mockReset();
    mockGetAccount.mockReset();
    // Ample cash behind any one-off account read: Use margin is off (lib/trading/margin.ts).
    mockGetAccount.mockResolvedValue({ cash: "1000000", buying_power: "1000000" });
    mockAgentConfigFindUnique.mockReset();
    // Default: analyst is enabled. Tests for the disabled-gate override this.
    // A 10% widest stop (its Stop when buying %, expert review 1.12-1), so these buys' 10% sales keep it.
    mockAgentConfigFindUnique.mockResolvedValue({
      enabled: true,
      name: "Test Analyst",
      autoStopPct: 10,
    });
  });

  it("does not refuse with 'research is stale' on a LONG thesis (advances past former gate site)", async () => {
    // The old gate fired at the directionCheck site, before Guardrail 3.
    // Provide args that fail Guardrail 3 (a sale above entry on a LONG)
    // and observe the rejection message: it is the sale's, not the
    // staleness one.
    mockThesisFindUnique.mockResolvedValueOnce({ direction: "LONG", status: "WATCHING", triggers: planTriggers({ entry: 100, target: 90, stop: 80 }) });
    mockPositionFindFirst.mockResolvedValueOnce(null);

    const result = await makeTool(makeCtx()).execute({
      ticker: "NVDA",
      direction: "LONG",
      entry_price: 100,
      sell_if_below: 105, // invalid for LONG — fails Guardrail 3
      sell_reason: "Under the base.",
      thesis_id: "thesis_stale_watching",
      notional: 5000,
    });

    expect(result.data.success).toBe(false);
    expect(result.data.tickers[0].tag).not.toBe("Stale");
    expect(String(result.summary)).not.toMatch(/research is/i);
    expect(String(result.summary)).toMatch(/the sale is past the price/i);
  });

  it("succeeds (uncertain Alpaca submit → success:true, PENDING) on what would have been a stale-research refusal", async () => {
    // Setup: a LONG thesis whose pre-P1-1 research would have failed the
    // staleness gate. We exercise the call all the way to Alpaca's
    // placeMarketOrder, then simulate a transient network error so the
    // code takes the "uncertain submit" branch which returns success:true
    // with status:PENDING. The point: the staleness gate did NOT refuse
    // and the call reached external submission.
    mockThesisFindUnique.mockResolvedValueOnce({ direction: "LONG", status: "WATCHING", triggers: planTriggers({ entry: 100, target: 120, stop: 90 }) });
    mockPositionFindFirst.mockResolvedValueOnce(null);

    // Live-price guardrail's quote fetch — non-fatal on throw, the live-
    // price guardrail then skips.
    mockGetLatestPrice.mockRejectedValueOnce(new Error("no creds"));

    // DB transaction: invoke the callback with our mock client and
    // return whatever the callback produces.
    mockPositionCreate.mockResolvedValue({
      id: "pos_1",
      symbol: "NVDA",
      direction: "LONG",
      quantity: 50,
    });
    mockOrderCreate.mockResolvedValue({ id: "order_1" });
    mockTransaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === "function") {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (arg as (tx: any) => Promise<unknown>)({
          // The watch's lock and its status, read before the buy is written (lib/proposals/watch-ends.ts).
          $queryRaw: jest.fn(async () => []),
          thesis: { findUnique: jest.fn(async () => ({ status: "WATCHING" })) },
          position: { create: mockPositionCreate },
          order: { create: mockOrderCreate, update: mockOrderUpdate },
          positionEvent: { create: mockPositionEventCreate },
          tradeDecision: { create: mockTradeDecisionCreate },
          runEvent: { create: mockRunEventCreate },
        });
      }
      return arg;
    });

    // Alpaca submit: throw a network-y error (no statusCode) → classified
    // as "uncertain" → returns success:true / PENDING.
    mockPlaceMarketOrder.mockRejectedValueOnce(new Error("network timeout"));

    const result = await makeTool(makeCtx()).execute({
      ticker: "NVDA",
      direction: "LONG",
      entry_price: 100,
      target_price: 120,
      sell_if_below: 90,
      sell_reason: "Under the base.",
      thesis_id: "thesis_stale_watching",
      notional: 5000,
    });

    expect(result.data.success).toBe(true);
    expect(result.data.status).toBe("PENDING");
    expect(result.data.fillStatus).toBe("PENDING");
    expect(String(result.summary)).not.toMatch(/research is/i);
    // Confirm we actually reached Alpaca's submission path, on the run's own book.
    expect(mockPlaceMarketOrder).toHaveBeenCalledTimes(1);
    expect(mockPlaceMarketOrder.mock.calls[0][2]).toBe("PAPER");
  });
});

/**
 * P1-24 B4 — Guardrail 0: place_trade must reject an UNRESEARCHED watchlist
 * seed. Per docs/plans/STATUS_TAXONOMY.md the seed sentinel migrated from
 * direction='PENDING' to direction=null. The gate is an ALLOWLIST on
 * LONG/SHORT, so it catches BOTH null (new) and 'PENDING' (legacy) — a
 * null-direction seed becoming trade-eligible is the catastrophic failure
 * this guards against. These tests pin that behavior; if the gate ever
 * reverts to checking only 'PENDING', the null case fails loudly here.
 *
 * Mock ordering note: the directionCheck is the FIRST prisma.thesis.findUnique
 * call inside execute() (after the enabled-gate + existing-position dedup),
 * so mockResolvedValueOnce on the thesis mock feeds exactly that lookup.
 */
describe("place_trade — Guardrail 0: unresearched-seed direction gate (P1-24 B4)", () => {
  beforeEach(() => {
    mockThesisFindUnique.mockReset();
    mockPositionFindFirst.mockReset();
    mockPositionCreate.mockReset();
    mockOrderCreate.mockReset();
    mockTransaction.mockReset();
    mockPlaceMarketOrder.mockReset();
    mockGetOrder.mockReset();
    mockGetLatestPrice.mockReset();
    mockGetAccount.mockReset();
    // Ample cash behind any one-off account read: Use margin is off (lib/trading/margin.ts).
    mockGetAccount.mockResolvedValue({ cash: "1000000", buying_power: "1000000" });
    mockAgentConfigFindUnique.mockReset();
    // A 10% widest stop (its Stop when buying %, expert review 1.12-1), so these buys' 10% sales keep it.
    mockAgentConfigFindUnique.mockResolvedValue({
      enabled: true,
      name: "Test Analyst",
      autoStopPct: 10,
    });
  });

  it("rejects a null-direction (unresearched) seed and never touches Alpaca", async () => {
    // The B4 sentinel: an unresearched user/builder/editor seed now stores
    // direction=null. The gate MUST reject it.
    mockThesisFindUnique.mockResolvedValueOnce({ direction: null });
    mockPositionFindFirst.mockResolvedValueOnce(null);

    const result = await makeTool(makeCtx()).execute({
      ticker: "NVDA",
      direction: "LONG",
      entry_price: 100,
      target_price: 120,
      sell_if_below: 90,
      sell_reason: "Under the base.",
      thesis_id: "thesis_null_seed",
      notional: 5000,
    });

    expect(result.data.success).toBe(false);
    expect(result.data.status).toBe("FAILED");
    expect(String(result.data.message)).toMatch(/has no research yet: send it to the Writer/i);
    expect(String(result.summary)).toMatch(/no research yet/i);
    // CRITICAL: the unresearched seed must NEVER reach order submission.
    expect(mockPlaceMarketOrder).not.toHaveBeenCalled();
    expect(mockPositionCreate).not.toHaveBeenCalled();
  });

  it("still rejects a legacy 'PENDING' seed (dual-read window)", async () => {
    // Pre-backfill rows still carry the legacy 'PENDING' string. The same
    // allowlist gate must reject those too.
    mockThesisFindUnique.mockResolvedValueOnce({ direction: "PENDING" });
    mockPositionFindFirst.mockResolvedValueOnce(null);

    const result = await makeTool(makeCtx()).execute({
      ticker: "AMD",
      direction: "LONG",
      entry_price: 100,
      target_price: 120,
      sell_if_below: 90,
      sell_reason: "Under the base.",
      thesis_id: "thesis_legacy_pending",
      notional: 5000,
    });

    expect(result.data.success).toBe(false);
    expect(result.data.status).toBe("FAILED");
    expect(mockPlaceMarketOrder).not.toHaveBeenCalled();
    expect(mockPositionCreate).not.toHaveBeenCalled();
  });

  it("does NOT block a committed LONG thesis at Guardrail 0 (positive control)", async () => {
    // A committed LONG must advance PAST Guardrail 0. We feed an invalid
    // sale so it fails at the LATER sale guard — proving the
    // direction gate let it through rather than rejecting on direction.
    mockThesisFindUnique.mockResolvedValueOnce({ direction: "LONG", status: "WATCHING", triggers: planTriggers({ entry: 100, target: 90, stop: 80 }) });
    mockPositionFindFirst.mockResolvedValueOnce(null);

    const result = await makeTool(makeCtx()).execute({
      ticker: "NVDA",
      direction: "LONG",
      entry_price: 100,
      sell_if_below: 105, // invalid for LONG — trips the later sale guard
      sell_reason: "Under the base.",
      thesis_id: "thesis_committed_long",
      notional: 5000,
    });

    expect(result.data.success).toBe(false);
    // The rejection is the sale guard, NOT the direction-commitment gate.
    expect(String(result.summary)).not.toMatch(/no research yet/i);
    expect(String(result.data.message ?? "")).not.toMatch(
      /has no research yet/i,
    );
    expect(String(result.summary)).toMatch(/the sale is past the price/i);
  });
});

describe("place_trade — analyst enabled gate (trading-paused)", () => {
  beforeEach(() => {
    mockThesisFindUnique.mockReset();
    mockPositionFindFirst.mockReset();
    mockPositionCreate.mockReset();
    mockOrderCreate.mockReset();
    mockTransaction.mockReset();
    mockPlaceMarketOrder.mockReset();
    mockGetOrder.mockReset();
    mockGetLatestPrice.mockReset();
    mockGetAccount.mockReset();
    // Ample cash behind any one-off account read: Use margin is off (lib/trading/margin.ts).
    mockGetAccount.mockResolvedValue({ cash: "1000000", buying_power: "1000000" });
    mockAgentConfigFindUnique.mockReset();
  });

  it("refuses with a clear 'analyst paused' message when AgentConfig.enabled is false", async () => {
    mockAgentConfigFindUnique.mockResolvedValueOnce({
      enabled: false,
      name: "Earnings Drift Trader",
    });

    const result = await makeTool(makeCtx()).execute({
      ticker: "AMBA",
      direction: "LONG",
      entry_price: 90,
      target_price: 115,
      sell_if_below: 80,
      sell_reason: "Under the base.",
      thesis_id: "thesis_amba_watching",
      notional: 1000,
    });

    expect(result.data.success).toBe(false);
    expect(result.data.status).toBe("FAILED");
    expect(String(result.data.message)).toMatch(/Earnings Drift Trader/);
    expect(String(result.data.message)).toMatch(/disabled/);
    expect(String(result.data.message)).toMatch(/new trades are paused/i);
    expect(String(result.summary)).toMatch(/analyst paused/i);

    // Critical: gate fired BEFORE Alpaca was touched.
    expect(mockPlaceMarketOrder).not.toHaveBeenCalled();
    expect(mockPositionCreate).not.toHaveBeenCalled();
  });

  it("succeeds normally when analyst is enabled (gate does not false-positive)", async () => {
    // Default beforeEach mock has enabled: true, but be explicit here for the
    // intent of this test.
    mockAgentConfigFindUnique.mockResolvedValueOnce({
      enabled: true,
      name: "Earnings Drift Trader",
    });
    mockThesisFindUnique.mockResolvedValueOnce({ direction: "LONG", status: "WATCHING", triggers: planTriggers({ entry: 95, target: 115, stop: 85 }) });
    mockPositionFindFirst.mockResolvedValueOnce(null);
    mockGetLatestPrice.mockResolvedValueOnce(95);
    mockGetAccount.mockResolvedValueOnce({
      cash: "1000000",
      buying_power: "1000000",
    });
    mockTransaction.mockImplementation(async (arg) => {
      if (typeof arg === "function") return arg({ position: { create: mockPositionCreate }, order: { create: mockOrderCreate } });
      return arg;
    });
    mockPlaceMarketOrder.mockRejectedValueOnce(new Error("network timeout"));

    const result = await makeTool(makeCtx()).execute({
      ticker: "AMBA",
      direction: "LONG",
      entry_price: 95,
      target_price: 115,
      sell_if_below: 85,
      sell_reason: "Under the base.",
      thesis_id: "thesis_amba_watching",
      notional: 1000,
    });

    // Should not be the enabled-gate refusal — it should advance past it.
    expect(String(result.summary)).not.toMatch(/analyst paused/i);
    expect(String(result.data.message ?? "")).not.toMatch(/new trades are paused/i);
  });

  it("does NOT call agentConfig lookup when no effectiveAnalystId is in scope (defensive)", async () => {
    // No analyst in scope (ctx.analystId unset): the gate should silently skip.
    mockThesisFindUnique.mockResolvedValueOnce({ direction: "LONG", status: "WATCHING", triggers: planTriggers({ entry: 100, target: 120, stop: 90 }) });
    mockPositionFindFirst.mockResolvedValueOnce(null);

    await makeTool(makeCtx({ analystId: undefined })).execute({
      ticker: "NVDA",
      direction: "LONG",
      entry_price: 100,
      target_price: 120,
      sell_if_below: 90,
      sell_reason: "Under the base.",
      thesis_id: "thesis_unscoped",
      notional: 5000,
    });

    expect(mockAgentConfigFindUnique).not.toHaveBeenCalled();
  });
});

/**
 * Order.rationale source on OPEN proposals — surfaced 2026-06-04 by the
 * NVTS 6/03 review. Pre-fix: place_trade's OPEN-side proposal path always
 * pulled `Order.rationale` from `thesis.snapshot` text — which is the
 * writer's WATCHING-side "this is a watch, not a buy" overview, not the
 * tactical agent's actual entry-decision rationale. So the principal,
 * approving a tactical-triggered entry, would read "the current setup is
 * not actionable" while clicking Approve on a real-money buy.
 *
 * Post-fix: place_trade accepts `entry_rationale` as an optional arg from
 * your chat. When it passes one, that text is used. When it doesn't, the
 * reason is empty until the run's note lands on it
 * (lib/proposals/auto-writeup.ts); the thesis snapshot is never used. CLOSE
 * proposals are unchanged.
 *
 * These tests pin the OPEN-side rationale source so the bug can't quietly
 * regress.
 */
describe("place_trade — Order.rationale source on OPEN proposals", () => {
  function setupProposalPath(opts: { snapshot?: string; livePrice?: number; plan?: { entry: number; target: number; stop: number } } = {}): void {
    mockThesisFindUnique.mockReset();
    mockPositionFindFirst.mockReset();
    mockPositionCreate.mockReset();
    mockOrderCreate.mockReset();
    mockTransaction.mockReset();
    mockPlaceMarketOrder.mockReset();
    mockGetLatestPrice.mockReset();
    mockGetAccount.mockReset();
    // Ample cash behind any one-off account read: Use margin is off (lib/trading/margin.ts).
    mockGetAccount.mockResolvedValue({ cash: "1000000", buying_power: "1000000" });
    mockAgentConfigFindUnique.mockReset();
    mockMaybeAwaitApproval.mockReset();

    // A 10% widest stop (its Stop when buying %, expert review 1.12-1), so these buys' 10% sales keep it.
    mockAgentConfigFindUnique.mockResolvedValue({
      enabled: true,
      name: "Test Analyst",
      autoStopPct: 10,
    });
    // First findUnique call — directionCheck against thesis.direction, and the plan the buy carries.
    mockThesisFindUnique.mockResolvedValueOnce({ direction: "LONG", status: "WATCHING", triggers: planTriggers(opts.plan ?? { entry: 30.59, target: 40, stop: 29.06 }) });
    // Second — the sizing lookup (conviction / horizon / setup, DAV-251).
    mockThesisFindUnique.mockResolvedValueOnce({ conviction: "MEDIUM", horizon: "TARGET", setupId: null });
    // Third: the read the proposal block once made for the thesis snapshot. The proposal no longer
    // reads it (its reason is the run's note), so this value is never used.
    mockThesisFindUnique.mockResolvedValueOnce({
      snapshot: {
        text: opts.snapshot ?? "the current setup is not actionable; keep watching",
        citations: [],
      },
    });
    mockPositionFindFirst.mockResolvedValueOnce(null);
    // Live-price guardrail wants price between stop and target for a LONG.
    // Default 30.59 matches the NVTS test args; other tests pass a custom value.
    mockGetLatestPrice.mockResolvedValueOnce(opts.livePrice ?? 30.59);
    mockGetAccount.mockResolvedValueOnce({ cash: "1000000", buying_power: "1000000" });

    mockPositionCreate.mockResolvedValue({
      id: "pos_proposal_1",
      symbol: "NVTS",
      direction: "LONG",
      quantity: 130,
    });
    mockOrderCreate.mockResolvedValue({ id: "order_proposal_1" });
    mockTransaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === "function") {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (arg as (tx: any) => Promise<unknown>)({
          // The watch's lock and its status, read before the buy is written (lib/proposals/watch-ends.ts).
          $queryRaw: jest.fn(async () => []),
          thesis: { findUnique: jest.fn(async () => ({ status: "WATCHING" })) },
          position: { create: mockPositionCreate },
          order: { create: mockOrderCreate, update: mockOrderUpdate },
          positionEvent: { create: mockPositionEventCreate },
          tradeDecision: { create: mockTradeDecisionCreate },
          runEvent: { create: mockRunEventCreate },
        });
      }
      return arg;
    });

    // The chokepoint — returns a non-null envelope so the tool returns
    // from the proposal path. Whatever args we pass here are what we
    // assert against.
    mockMaybeAwaitApproval.mockResolvedValue({
      state: "awaiting_approval",
      orderId: "order_proposal_1",
      positionId: "pos_proposal_1",
      expiresAt: new Date(Date.now() + 86_400_000),
    });
  }

  it("uses entry_rationale verbatim when the tactical agent passes one (NVTS 2026-06-03 shape)", async () => {
    setupProposalPath({
      snapshot: "NVTS remains a watch-only momentum candidate; the current setup is not actionable",
    });

    const tacticalEntryReason =
      "Trigger validated: $NVTS was trading ~$30.59, above the $29.50 continuation level, with the bullish SMA structure intact and no contradicting headline.";

    const result = await makeTool(makeCtx()).execute({
      ticker: "NVTS",
      direction: "LONG",
      entry_price: 30.59,
      target_price: 40,
      sell_if_below: 29.06,
      sell_reason: "Under the base.",
      thesis_id: "thesis_nvts_watching",
      notional: 4000,
      entry_rationale: tacticalEntryReason,
    });

    expect(result.data.status).toBe("PROPOSED");
    expect(mockMaybeAwaitApproval).toHaveBeenCalledTimes(1);
    const callArgs = mockMaybeAwaitApproval.mock.calls[0][0];
    // The reason is the agent's words alone; the sizing line goes to the agent, not the owner's card.
    expect(callArgs.rationale).toBe(tacticalEntryReason);
    expect((result.data.sizing as string[]).join(" ")).toMatch(/A full buy: \$[\d,]+, this analyst's trade size/);
    // Critical anti-regression: the stale snapshot text must NOT have leaked
    // through.
    expect(callArgs.rationale).not.toMatch(/not actionable/i);
    expect(callArgs.rationale).not.toMatch(/watch-only/i);
  });

  it("trims whitespace on entry_rationale (defensive)", async () => {
    setupProposalPath();

    const result = await makeTool(makeCtx()).execute({
      ticker: "NVTS",
      direction: "LONG",
      entry_price: 30.59,
      target_price: 40,
      sell_if_below: 29.06,
      sell_reason: "Under the base.",
      thesis_id: "thesis_nvts_watching",
      notional: 4000,
      entry_rationale: "   Trigger validated: $NVTS broke above $29.50.   ",
    });

    expect(mockMaybeAwaitApproval).toHaveBeenCalledTimes(1);
    const callArgs = mockMaybeAwaitApproval.mock.calls[0][0];
    expect(callArgs.rationale).toBe("Trigger validated: $NVTS broke above $29.50.");
    expect((result.data.sizing as string[]).join(" ")).toMatch(/A full buy: \$[\d,]+, this analyst's trade size/);
  });

  it("never falls back to thesis.snapshot when entry_rationale is absent: the run's note is the reason", async () => {
    const fallbackSnapshot =
      "$NTNX is a watching candidate with a clean catalyst setup ahead of the print.";
    setupProposalPath({ snapshot: fallbackSnapshot, livePrice: 80, plan: { entry: 80, target: 95, stop: 74 } });

    const result = await makeTool(makeCtx()).execute({
      ticker: "NTNX",
      direction: "LONG",
      entry_price: 80,
      target_price: 95,
      sell_if_below: 74,
      sell_reason: "Under the base.",
      thesis_id: "thesis_ntnx_watching",
      notional: 4000,
      // entry_rationale intentionally omitted
    });

    expect(mockMaybeAwaitApproval).toHaveBeenCalledTimes(1);
    const callArgs = mockMaybeAwaitApproval.mock.calls[0][0];
    // No reason at all: the run's note lands at the end of the run. Never the snapshot, never a sizing line.
    expect(callArgs.rationale).toBeNull();
    expect((result.data.sizing as string[]).join(" ")).toMatch(/A full buy: \$[\d,]+, this analyst's trade size/);
  });

  it("an empty entry_rationale is no reason either", async () => {
    const fallbackSnapshot = "watching candidate, snapshot text";
    setupProposalPath({ snapshot: fallbackSnapshot, livePrice: 200, plan: { entry: 200, target: 240, stop: 184 } });

    const result = await makeTool(makeCtx()).execute({
      ticker: "TXN",
      direction: "LONG",
      entry_price: 200,
      target_price: 240,
      sell_if_below: 184,
      sell_reason: "Under the base.",
      thesis_id: "thesis_txn_watching",
      notional: 4000,
      entry_rationale: "",
    });

    expect(mockMaybeAwaitApproval).toHaveBeenCalledTimes(1);
    const callArgs = mockMaybeAwaitApproval.mock.calls[0][0];
    expect(callArgs.rationale).toBeNull();
    expect((result.data.sizing as string[]).join(" ")).toMatch(/A full buy: \$[\d,]+, this analyst's trade size/);
  });

  it("a whitespace-only entry_rationale is no reason either", async () => {
    const fallbackSnapshot = "snapshot text";
    setupProposalPath({ snapshot: fallbackSnapshot, livePrice: 200, plan: { entry: 200, target: 240, stop: 184 } });

    const result = await makeTool(makeCtx()).execute({
      ticker: "TXN",
      direction: "LONG",
      entry_price: 200,
      target_price: 240,
      sell_if_below: 184,
      sell_reason: "Under the base.",
      thesis_id: "thesis_txn_watching",
      notional: 4000,
      entry_rationale: "   \n   ",
    });

    expect(mockMaybeAwaitApproval).toHaveBeenCalledTimes(1);
    const callArgs = mockMaybeAwaitApproval.mock.calls[0][0];
    expect(callArgs.rationale).toBeNull();
    expect((result.data.sizing as string[]).join(" ")).toMatch(/A full buy: \$[\d,]+, this analyst's trade size/);
  });
});

describe("place_trade — sized by risk when no size is given (DAV-251)", () => {
  it("sizes from the stop distance; the sizing, open-risk and regime lines go to the agent and the run's event, never on the proposal", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { loadAccountRisk } = require("@/lib/agent/load-account-risk");
    (loadAccountRisk as jest.Mock).mockResolvedValueOnce({
      equity: 100_000,
      holdings: [],
      open: { riskDollars: 3_000, riskPct: 3, perName: [{ symbol: "MU", riskDollars: 3_000 }], unstopped: [], byIndustry: new Map() },
      regime: { regime: "RISK_ON", line: "Market risk-on: SPY above both averages." },
    });

    mockThesisFindUnique.mockReset();
    mockPositionFindFirst.mockReset();
    mockPositionCreate.mockReset();
    mockOrderCreate.mockReset();
    mockGetLatestPrice.mockReset();
    mockAgentConfigFindUnique.mockReset();
    mockMaybeAwaitApproval.mockReset();
    // enabled check, then the riskPct lookup
    mockAgentConfigFindUnique.mockResolvedValue({ enabled: true, name: "Test Analyst", riskPct: 1, autoStopPct: 10 });
    mockThesisFindUnique.mockResolvedValueOnce({ direction: "LONG", status: "WATCHING", triggers: planTriggers({ entry: 100, target: 130, stop: 90 }) });
    mockThesisFindUnique.mockResolvedValueOnce({ conviction: "HIGH", horizon: "TARGET", setupId: null });
    mockThesisFindUnique.mockResolvedValueOnce({ snapshot: { text: "watching", citations: [] } });
    mockPositionFindFirst.mockResolvedValueOnce(null);
    mockGetLatestPrice.mockResolvedValueOnce(100);
    mockPositionCreate.mockResolvedValue({ id: "pos_r", symbol: "ABC", direction: "LONG", quantity: 100 });
    mockOrderCreate.mockResolvedValue({ id: "order_r" });
    mockTransaction.mockImplementation(async (arg: unknown) =>
      typeof arg === "function"
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? (arg as (tx: any) => Promise<unknown>)({
            $queryRaw: jest.fn(async () => []),
            thesis: { findUnique: jest.fn(async () => ({ status: "WATCHING" })) },
            position: { create: mockPositionCreate },
            order: { create: mockOrderCreate, update: mockOrderUpdate },
            positionEvent: { create: mockPositionEventCreate },
            tradeDecision: { create: mockTradeDecisionCreate },
            runEvent: { create: mockRunEventCreate },
          })
        : arg,
    );
    mockMaybeAwaitApproval.mockResolvedValue({
      state: "awaiting_approval",
      orderId: "order_r",
      positionId: "pos_r",
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const result = await makeTool(makeCtx({ tradeSize: 10_000, maxPositionTotal: 20_000 })).execute({
      ticker: "ABC",
      direction: "LONG",
      entry_price: 100,
      sell_if_below: 90,
      sell_reason: "Under the pivot's base.",
      thesis_id: "thesis_abc",
      entry_rationale: "Closed above the pivot on 1.8× volume.",
      size: "full",
    });

    // The analyst's $10,000 trade size at $100: 100 shares. The $90 floor decides when it sells, not how much (g-sizing-ways).
    expect(mockPositionCreate.mock.calls[0][0].data.quantity).toBe(100);
    expect(mockMaybeAwaitApproval.mock.calls[0][0].rationale).toBe("Closed above the pivot on 1.8× volume.");
    const lines = [
      "A full buy: $10,000, this analyst's trade size, about 100 shares.",
      "The position: 100 shares, $10,000, 10.0% of the account. Floor $90.00, 10.0% under the buy, set by the agent.",
      "If every floor hit after this buy, the account would lose 4.0% ($4,000).",
      "ABC has no playbook: once bought it gets only this floor and the account's rules, with no trim, add or time check. The Writer can pick one first.",
      "Market risk-on: SPY above both averages.",
    ];
    const told = (result.data.sizing as string[]).join("\n");
    const kept = (mockRunEventCreate.mock.calls.at(-1)![0].data.payload.sizing as string[]).join("\n");
    for (const line of lines) expect([told.includes(line), kept.includes(line)]).toEqual([true, true]);
  });
});

/**
 * The analyst's settings size the buy, never a number the model types
 * (DAV-317). Production: PEAD Specialist proposed a $3,566 HPE entry against
 * a $14,000 largest trade. Since g-sizing-ways (Dec 4, 2026) a run picks a
 * full or half buy of the analyst's trade size and code computes the dollars;
 * only the owner's chat names an amount.
 */
describe("place_trade — the analyst's rules size the buy, never the model (DAV-317)", () => {
  /** The thesis row's plan the buy carries (its target and floor triggers). */
  function primeGate(plan: { entry: number; target: number; stop: number } = { entry: 30, target: 40, stop: 26 }): void {
    mockThesisFindUnique.mockReset();
    mockPositionFindFirst.mockReset();
    mockPositionCreate.mockReset();
    mockOrderCreate.mockReset();
    mockTransaction.mockReset();
    mockPlaceMarketOrder.mockReset();
    mockGetLatestPrice.mockReset();
    mockGetAccount.mockReset();
    // Ample cash behind any one-off account read: Use margin is off (lib/trading/margin.ts).
    mockGetAccount.mockResolvedValue({ cash: "1000000", buying_power: "1000000" });
    mockAgentConfigFindUnique.mockReset();
    mockAgentConfigFindFirst.mockReset();
    mockMaybeAwaitApproval.mockReset();

    mockAgentConfigFindUnique.mockResolvedValue({
      enabled: true,
      name: "PEAD Specialist",
      autoStopPct: 10,
    });
    mockThesisFindUnique
      .mockResolvedValueOnce({ direction: "LONG", status: "WATCHING", triggers: planTriggers(plan) }) // directionCheck + the plan
      .mockResolvedValueOnce({ snapshot: { text: "snap", citations: [] } });
    mockPositionFindFirst.mockResolvedValueOnce(null);
    mockGetLatestPrice.mockResolvedValue(30);
    mockGetAccount.mockResolvedValue({ cash: "1000000", buying_power: "1000000" });
    mockPositionCreate.mockResolvedValue({
      id: "pos_1",
      symbol: "HPE",
      direction: "LONG",
      quantity: 100,
    });
    mockOrderCreate.mockResolvedValue({ id: "order_1" });
    mockTransaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === "function") {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (arg as (tx: any) => Promise<unknown>)({
          // The watch's lock and its status, read before the buy is written (lib/proposals/watch-ends.ts).
          $queryRaw: jest.fn(async () => []),
          thesis: { findUnique: jest.fn(async () => ({ status: "WATCHING" })) },
          position: { create: mockPositionCreate },
          order: { create: mockOrderCreate, update: mockOrderUpdate },
          positionEvent: { create: mockPositionEventCreate },
          tradeDecision: { create: mockTradeDecisionCreate },
          runEvent: { create: mockRunEventCreate },
        });
      }
      return arg;
    });
    mockMaybeAwaitApproval.mockResolvedValue({
      state: "awaiting_approval",
      orderId: "order_1",
      positionId: "pos_1",
      expiresAt: new Date(Date.now() + 86_400_000),
    });
  }

  const baseArgs = {
    ticker: "HPE",
    direction: "LONG" as const,
    entry_price: 30,
    target_price: 40,
    sell_if_below: 27, // 10% under the buy: the analyst's widest stop
    sell_reason: "Under the base.",
    thesis_id: "thesis_hpe",
  };

  it("inside a run, a notional the model typed is ignored and the buy is the analyst's trade size", async () => {
    primeGate();

    const result = await makeTool(
      makeCtx({ tradeSize: 14000 }),
    ).execute({ ...baseArgs, notional: 3566 });

    // Not refused, not $3,566: a full buy of the analyst's $14,000 trade size (g-sizing-ways).
    expect(result.data.status).toBe("PROPOSED");
    expect(mockMaybeAwaitApproval).toHaveBeenCalledTimes(1);
    const sizing = (result.data.sizing as string[]).join(" ");
    expect(sizing).toMatch(/A full buy: \$[\d,]+, this analyst's trade size/);
    expect(sizing).not.toMatch(/Sized by/);
  });

  it("inside a run, a share count the model typed is ignored the same way", async () => {
    primeGate({ entry: 922, target: 1100, stop: 800 });
    mockGetLatestPrice.mockResolvedValue(922);

    const result = await makeTool(
      makeCtx({ tradeSize: 15000 }),
    ).execute({ ...baseArgs, ticker: "LITE", entry_price: 922, target_price: 1100, sell_if_below: 830, stop_loss: 800, shares: 1 });

    expect(result.data.status).toBe("PROPOSED");
    expect((result.data.sizing as string[]).join(" ")).toMatch(/A full buy: \$[\d,]+, this analyst's trade size/);
  });

  it("with no analyst's trade size, a run's buy is refused: no number from code stands in", async () => {
    primeGate();

    const result = await makeTool(makeCtx({ tradeSize: undefined, maxPositionTotal: undefined })).execute({ ...baseArgs, size: "full" });

    expect(result.data.status).toBe("FAILED");
    expect(result.data.message).toContain("the owner names the dollars in the chat");
    expect(mockMaybeAwaitApproval).not.toHaveBeenCalled();
  });

  it("with no analyst's trade size, the owner's chat names the dollars and the buy goes through", async () => {
    primeGate();

    const result = await makeTool(makeCtx({ runMode: "PRINCIPAL_CHAT", tradeSize: undefined, maxPositionTotal: undefined })).execute({ ...baseArgs, notional: 6000 });

    expect(result.data.status).toBe("PROPOSED");
    expect((result.data.sizing as string[]).join(" ")).toContain("Sized by the owner: $6,000.");
  });

  it("inside a run, a half buy is half the analyst's trade size", async () => {
    primeGate();

    const result = await makeTool(makeCtx({ tradeSize: 14000 })).execute({ ...baseArgs, size: "half" });

    expect(result.data.status).toBe("PROPOSED");
    expect((result.data.sizing as string[]).join(" ")).toMatch(/A half buy: \$7,000, half this analyst's \$14,000 trade size, about 233 shares\./);
  });

  it("in the principal chat, the number is honored and an in-band size says so plainly", async () => {
    primeGate();

    const result = await makeTool(
      makeCtx({ runMode: "PRINCIPAL_CHAT", tradeSize: 14000 }),
    ).execute({ ...baseArgs, notional: 9000 });

    expect(result.data.status).toBe("PROPOSED");
    expect((result.data.sizing as string[]).join(" ")).toMatch(/^The position: 300 shares, \$9,000\..* Sized by the owner: \$9,000\./);
  });

  it("in the principal chat, a number below the trade size is honored as named — not refused", async () => {
    primeGate();

    const result = await makeTool(
      makeCtx({ runMode: "PRINCIPAL_CHAT", tradeSize: 14000 }),
    ).execute({ ...baseArgs, notional: 3566 });

    expect(result.data.status).toBe("PROPOSED");
    expect((result.data.sizing as string[]).join(" ")).toMatch(/Sized by the owner: \$3,566\./);
  });

  it("in the principal chat, a number above the trade size is honored with the line — not refused", async () => {
    primeGate();

    const result = await makeTool(
      makeCtx({ runMode: "PRINCIPAL_CHAT", tradeSize: 6000, runEnvironment: "LIVE" }),
    ).execute({ ...baseArgs, notional: 9000 });

    expect(result.data.status).toBe("PROPOSED");
    expect((result.data.sizing as string[]).join(" ")).toMatch(/Sized by the owner: \$9,000, above the analyst's trade size \(\$6,000\)\./);
  });
});
