/**
 * g-floor-copy: a holding's floor is read from its triggers, everywhere.
 *
 * On Dec 3 the position's saved copy of the floor disagreed with the stock's
 * own trigger on three holdings: NVDA's copy said $236 while its sale was at
 * $148, IOT's $42.70 against $41, PLTR's $170 against $172.23. The copy was
 * saved at the buy and moved by some edits and not others. The rows below are
 * those holdings with their triggers as they stood, read the way the daily
 * email, the trades page, the approval card and the proposal lists now read
 * them (stand-in costs and peaks).
 */
import { prismaDouble, thesisRow, positionRow, openingOrderRow, REPLAY_ACCOUNT_ID } from "@/lib/replay";
import type { PrismaDouble } from "@/lib/replay";

let db: PrismaDouble;
jest.mock("@/lib/prisma", () => ({
  get prisma() {
    return db;
  },
}));

import { holdingFloor, loadHoldingFloors } from "./holding-floor";

const TECH = "analyst_tech_leaders";
const PEAD = "analyst_pead";
const sale = (id: string, value: number, extra: Record<string, unknown> = {}) => ({
  id, action: "EXIT", source: "AGENT", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value }, rationale: "The floor.", ...extra,
});
const look = (id: string, value: number) => ({ id, action: "REVIEW", source: "AGENT", fireMode: "NEXT_MORNING", predicate: { watch: "price", is: "below", value }, rationale: "A look first." });

const NVDA = positionRow({ id: "pos_nvda", analystId: TECH, symbol: "NVDA", avgCost: 205.4, peakPrice: 212, environment: "LIVE" });
const IOT = positionRow({ id: "pos_iot", analystId: PEAD, symbol: "IOT", avgCost: 42.695, peakPrice: 43.62, environment: "LIVE" });
const PLTR = positionRow({ id: "pos_pltr", analystId: TECH, symbol: "PLTR", avgCost: 192.01, peakPrice: 207, environment: "LIVE" });

function seed(extra: { thesis?: Record<string, unknown>[]; position?: Record<string, unknown>[]; order?: Record<string, unknown>[] } = {}) {
  db = prismaDouble({
    thesis: [
      thesisRow({ id: "t_nvda", ticker: "NVDA", status: "HOLDING", direction: "LONG", analystId: TECH, triggers: [sale("nvda_floor", 148), look("nvda_look", 170)] }),
      thesisRow({ id: "t_iot", ticker: "IOT", status: "HOLDING", direction: "LONG", analystId: PEAD, triggers: [sale("iot_floor", 41)] }),
      thesisRow({ id: "t_pltr", ticker: "PLTR", status: "HOLDING", direction: "LONG", analystId: TECH, triggers: [sale("pltr_floor", 172.23), sale("pltr_wide", 160)] }),
      ...(extra.thesis ?? []),
    ],
    position: [NVDA, IOT, PLTR, ...(extra.position ?? [])],
    // Each position's opening order names its thesis: the one link.
    order: [openingOrderRow(NVDA, "t_nvda"), openingOrderRow(IOT, "t_iot"), openingOrderRow(PLTR, "t_pltr"), ...(extra.order ?? [])],
  });
}

const asRead = (p: Record<string, unknown>) => p as { id: string; analystId: string; symbol: string; direction: string; avgCost: number; peakPrice: number | null };

describe("Dec 3: the floor each holding shows is its own trigger, not the copy saved at the buy", () => {
  beforeEach(() => seed());

  it("NVDA reads $148 (its copy said $236), IOT $41 (copy $42.70), PLTR $172.23 (copy $170)", async () => {
    const floors = await loadHoldingFloors(REPLAY_ACCOUNT_ID, [NVDA, IOT, PLTR].map(asRead));
    expect(Object.fromEntries(floors)).toEqual({ pos_nvda: 148, pos_iot: 41, pos_pltr: 172.23 });
  });

  it("a review line under the price is a review, not a floor; of two sales the tighter one is the floor", () => {
    expect(holdingFloor({ direction: "LONG", avgCost: 205.4, triggers: [look("l", 190)] })).toBeNull();
    expect(holdingFloor({ direction: "LONG", avgCost: 192.01, triggers: [sale("a", 160), sale("b", 172.23)] })).toBe(172.23);
  });

  it("a floor the price has passed is still the floor: the reader names it, as the stock's page does", () => {
    expect(holdingFloor({ direction: "LONG", avgCost: 205.4, price: 140, triggers: [sale("nvda_floor", 148, { lastFiredAt: "2026-12-01T15:00:00Z" })] })).toBe(148);
  });

  it("a short's floor is its buy-back above the price", () => {
    expect(holdingFloor({ direction: "SHORT", avgCost: 50, triggers: [{ id: "s", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "above", value: 55 }, rationale: "The floor." }] })).toBe(55);
  });

  it("a holding with no sale has no floor: none is made up (the trades page drew one 10% under the cost)", async () => {
    const bare = positionRow({ id: "pos_bare", analystId: PEAD, symbol: "BARE", avgCost: 50 });
    seed({ thesis: [thesisRow({ id: "t_bare", ticker: "BARE", status: "HOLDING", direction: "LONG", analystId: PEAD, triggers: [look("bare_look", 45)] })], position: [bare], order: [openingOrderRow(bare, "t_bare")] });
    const floors = await loadHoldingFloors(REPLAY_ACCOUNT_ID, [asRead(bare)]);
    expect(floors.get("pos_bare")).toBeNull();
  });

  it("a holding filed under another analyst reads the thesis its orders name", async () => {
    const moved = positionRow({ id: "pos_nvda_moved", analystId: PEAD, symbol: "NVDA", avgCost: 205.4 });
    seed({ position: [moved], order: [openingOrderRow(moved, "t_nvda")] });
    const floors = await loadHoldingFloors(REPLAY_ACCOUNT_ID, [asRead(moved)]);
    expect(floors.get("pos_nvda_moved")).toBe(148);
  });

  it("a holding whose orders name no thesis has no floor: never another holding's on the same stock", async () => {
    const unlinked = positionRow({ id: "pos_nvda_unlinked", analystId: TECH, symbol: "NVDA", avgCost: 205.4 });
    seed({ position: [unlinked] });
    const floors = await loadHoldingFloors(REPLAY_ACCOUNT_ID, [asRead(unlinked)]);
    expect(floors.get("pos_nvda_unlinked")).toBeNull();
  });
});

describe("review of #1248: a waiting buy shows its own order's floor, never another analyst's", () => {
  beforeEach(() => seed());

  it("PEAD's waiting NVDA buy reads none from triggers (the email shows its order's $190), not Tech Leaders' $148", async () => {
    // The buy is staged, its thesis still a PEAD watch; Tech Leaders holds NVDA with its sale at $148.
    seed({ thesis: [thesisRow({ id: "t_nvda_pead", ticker: "NVDA", status: "WATCHING", direction: "LONG", analystId: PEAD, triggers: [] })] });
    const waiting = { ...asRead(positionRow({ id: "pos_nvda_pead", analystId: PEAD, symbol: "NVDA", avgCost: 200 })), status: "PENDING_APPROVAL" };
    const floors = await loadHoldingFloors(REPLAY_ACCOUNT_ID, [waiting]);
    expect(floors.get("pos_nvda_pead")).toBeNull();
    // As daily-run-digest reads it: the triggers' floor, else the order's.
    expect(floors.get("pos_nvda_pead") ?? 190).toBe(190);
  });

  it("a filled buy reads the thesis its order names, even when another analyst holds the stock too", async () => {
    const peadNvda = positionRow({ id: "pos_nvda_pead", analystId: PEAD, symbol: "NVDA", avgCost: 200 });
    seed({ thesis: [thesisRow({ id: "t_nvda_pead", ticker: "NVDA", status: "HOLDING", direction: "LONG", analystId: PEAD, triggers: [sale("pead_floor", 190)] })], position: [peadNvda], order: [openingOrderRow(peadNvda, "t_nvda_pead")] });
    const filled = { ...asRead(peadNvda), status: "OPEN" };
    const floors = await loadHoldingFloors(REPLAY_ACCOUNT_ID, [filled, { ...asRead(NVDA), status: "OPEN" }]);
    expect(Object.fromEntries(floors)).toEqual({ pos_nvda_pead: 190, pos_nvda: 148 });
  });
});
