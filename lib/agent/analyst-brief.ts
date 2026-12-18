/**
 * analyst-brief.ts — the analyst, rendered once (step 10,
 * docs/plans/AGENT_ARCHITECTURE.md §11.6).
 *
 * Every door that works for one analyst puts `analystBrief` in its prompt and
 * renders no part of the analyst itself: the morning run and the Run button,
 * the trigger run, the chat pinned to an analyst, the writer and discovery.
 * The brief is the analyst's name, its strategy word for word, its rules'
 * numbers and the stocks it may cover (its fence, where it narrows them), the room it has when the
 * caller knows it, and the playbooks it trades, by name. It is the shared
 * analyst text get_analysts replies with. Nothing else:
 * the job, the stock and the house rules are each agent's own.
 *
 * A playbook is written once, by `playbookText` (lib/agent/knowledge/playbooks.ts), and a run that
 * chooses among them reads each there. The brief names them, so a playbook reaches a run once
 * (ER-150: its first line was in the brief and again at the head of its text).
 *
 * Pure and safe in the browser: modes.ts, which client components import,
 * renders the brief for the chat.
 */
import { capacityLine, roomCell, type AnalystCapacity } from "@/lib/agent/capacity";
import { playbookTitle, setupsForAnalyst } from "@/lib/agent/knowledge/setups";
import type { SetupOverrides } from "@/lib/agent/knowledge/setup-overrides";
import { mostInOneStock, tradeSizeOf } from "@/lib/agent/position-sizing";
import { sentenceOf } from "@/lib/agent/triggers/condition/describe";
import { GICS_SECTORS } from "@/lib/universe/gics";
import type { ToolUIItem } from "@/lib/agent/tool-result";

/**
 * The analyst as the brief reads it: an AgentConfig row, or the same fields
 * after a step boundary (a money column comes back as a string, a bound as a
 * number or a bigint). Unset fields render as the morning run always rendered
 * them.
 */
export interface BriefAnalyst extends UniverseAnalyst {
  /** The id a tool takes: its heading names it. */
  id?: string | null;
  name?: string | null;
  /** What it is for, in a sentence: its heading's For line. */
  description?: string | null;
  /** Its book, paper or live: its heading names it. */
  tradingEnvironment?: string | null;
  analystPrompt?: string | null;
  directionBias?: string | null;
  tradeSize?: unknown;
  maxPositionTotal?: unknown;
  maxOpenPositions?: number | null;
  setupIds?: readonly string[] | null;
  /** False when the owner has paused it: its brief's head says so. */
  enabled?: boolean | null;
  /** The account's playbook numbers over the catalog (loadSetupOverrides). */
  setupOverrides?: SetupOverrides | null;
  /** The owner's "Agents can only tighten a stop or a Stop watching line" (Account.agentsOnlyRaiseStops). Absent means on, as the trigger tool reads it. */
  agentsOnlyRaiseStops?: boolean | null;
  /** Its own sell rules as stored (AgentConfig.triggers): the Triggers tab get_analysts writes after the brief. */
  triggers?: unknown;
}

/** The fence fields: what the analyst may cover. */
export interface UniverseAnalyst {
  sectors?: readonly string[] | null;
  marketCapMin?: unknown;
  marketCapMax?: unknown;
  exclusionList?: readonly string[] | null;
}

/** The fields the brief reads, for a script that saves an analyst for a replay. */
export const BRIEF_FIELDS = [
  "id", "name", "description", "tradingEnvironment", "analystPrompt", "directionBias",
  "tradeSize", "maxPositionTotal", "maxOpenPositions", "setupIds",
  "sectors", "marketCapMin", "marketCapMax", "exclusionList",
] as const;

function amount(v: unknown): number | undefined {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The brief's two money lines, the settings as stored; one not set says so, and no number stands in. */
export function sizingLines(sizes: { tradeSize?: number | null; maxPositionTotal?: number | null }): string[] {
  const trade = tradeSizeOf(sizes);
  const most = mostInOneStock(sizes);
  return [
    trade != null ? `- Trade size: ${dollars(trade)} a full buy, half of it a half buy; an add is half` : "- Trade size: not set; a buy needs the owner to name its dollars",
    most != null ? `- Most in one stock: ${dollars(most)}, adds included` : "- Most in one stock: not set",
  ];
}

/**
 * Who may lower a floor: the owner's setting as it stands, said once, among the analyst's rules (expert review
 * F1-21). It was six sentences in five instruction texts and a tool, four of them wrong with the setting off.
 * Absent means on. Each line says what applyTriggerOps does (lib/agent/triggers/ops.ts, ./triggers/ratchet.ts):
 * on, an agent raises any floor, the owner's included, and it stays the owner's; it lowers or removes none, and
 * loosens no watch's Stop watching line. Off, it moves its own either way, and the owner's stop not at all
 * (`ownersReason`). Tested against the code in triggers/owners-trigger.replay.test.ts.
 */
export function floorsLine(agentsOnlyRaiseStops: boolean | null | undefined): string {
  return agentsOnlyRaiseStops === false
    ? "Floors: you can raise or lower your own; one the owner set is theirs to move."
    : "Floors: you can raise one, the owner's included (it stays theirs). Lowering or removing a floor, or a watch's Stop watching line, is the owner's.";
}

function directionLabel(bias: string | null | undefined): string {
  if (!bias || bias === "BOTH") return "Long & Short";
  if (bias === "LONG_ONLY") return "LONG only";
  if (bias === "SHORT_ONLY") return "SHORT only";
  return bias;
}

/**
 * The playbooks it trades (`setupsForAnalyst`): the ones it chose, or with none chosen the eight every such analyst
 * trades. Before the ER-150 review an analyst with none chosen said "none" and traded the eight. By name and id for
 * the model; by name on the owner's page, where an id is the model's.
 */
function playbookTitles(setupIds: readonly string[] | null | undefined, ids = true): string {
  return setupsForAnalyst(setupIds).map((s) => (ids ? playbookTitle(s) : s.words.name)).join(", ");
}

/** The playbooks it trades, by name and id, one line. */
export function playbooksLine(analyst: Pick<BriefAnalyst, "setupIds">): string {
  return `Playbooks: ${playbookTitles(analyst.setupIds)}`;
}

/** What it is for, in a line; none saved, "none". */
const forCell = (description: string | null | undefined) => oneLine(description) || "none";

const oneLine = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** How a paused analyst is named, in its line and at the head of its brief. */
export const PAUSED = "paused: no new buys";

/**
 * The analyst as a line: one row of the analysts table, wherever analysts are listed (get_analysts, each
 * analyst at the account level, the other analysts in a book). The model reads `analystsTable`, the page draws
 * `analystsTableItem`, both from these columns (ER-150: it was JSON in one tool, four lines in another, a room
 * line up front and a block each in the other analysts).
 */
export interface LineAnalyst extends UniverseAnalyst {
  id: string;
  name: string;
  /** False when the owner has paused it. */
  enabled?: boolean | null;
  /** Its book, paper or live. */
  tradingEnvironment?: string | null;
  /** What it is for, in a sentence, as the owner or the builder saved it. */
  description?: string | null;
  tradeSize?: unknown;
  maxPositionTotal?: unknown;
  setupIds?: readonly string[] | null;
  /** Its slots in its book, as place_trade counts them (lib/agent/slots.ts). */
  room?: AnalystCapacity | null;
}

export const ANALYST_COLUMNS = ["Analyst", "Status", "For", "May cover", "Positions", "Trade size", "Most in one stock", "Playbooks"] as const;


/** One analyst's cells, in ANALYST_COLUMNS' order: with its id and its playbooks' ids for the model, by name on the page. */
export function analystCells(a: LineAnalyst, ids = true): string[] {
  const trade = tradeSizeOf({ tradeSize: amount(a.tradeSize) });
  const most = mostInOneStock({ maxPositionTotal: amount(a.maxPositionTotal) });
  const book = a.tradingEnvironment ? ` · ${a.tradingEnvironment.toLowerCase()}` : "";
  return [
    ids ? `${a.name} (${a.id})` : a.name,
    `${a.enabled === false ? PAUSED : "on"}${book}`,
    forCell(a.description),
    fenceLines(a).join("; ") || "any stock",
    roomCell(a.room) || "not read",
    trade != null ? dollars(trade) : "not set",
    most != null ? dollars(most) : "not set",
    playbookTitles(a.setupIds, ids),
  ];
}

/** The analysts as the model reads them: the columns, then a line each. */
export function analystsTable(analysts: readonly LineAnalyst[]): string {
  return [ANALYST_COLUMNS.join(" | "), ...analysts.map((a) => analystCells(a).join(" | "))].join("\n");
}

/** The same rows, as the page draws them: an analyst and its playbooks by name; the ids are the model's. */
export function analystsTableItem(analysts: readonly LineAnalyst[]): Extract<ToolUIItem, { kind: "table" }> {
  return { kind: "table", columns: [...ANALYST_COLUMNS], rows: analysts.map((a) => ({ cells: analystCells(a, false) })) };
}

/**
 * The analyst in full, as every door reads it, the same on each of its runs. `room`
 * is how full it is, for the chat pinned to it and get_analysts at full; every other run reads its
 * room, from get_analysts (lib/agent/tools/get-analysts.ts).
 */
export function analystBrief(analyst: BriefAnalyst, room?: AnalystCapacity | null): string {
  const sizes = { tradeSize: amount(analyst.tradeSize), maxPositionTotal: amount(analyst.maxPositionTotal) };
  const rules = [
    `- Direction: ${directionLabel(analyst.directionBias)}`,
    ...sizingLines(sizes),
    `- Max open positions: ${analyst.maxOpenPositions ?? 5}`,
    `- ${floorsLine(analyst.agentsOnlyRaiseStops)}`,
    ...fenceLines(analyst).map((l) => `- ${l}`),
  ];
  const roomLine = capacityLine(room);
  if (roomLine) rules.push(`- ${roomLine}`);
  return [
    [briefHeading(analyst), ...(oneLine(analyst.description) ? [`For: ${oneLine(analyst.description)}`] : [])].join("\n"),
    ...(analyst.analystPrompt ? [analyst.analystPrompt] : []),
    ["Rules:", ...rules].join("\n"),
    playbooksLine(analyst),
  ].join("\n\n");
}

/**
 * The brief's first line: the analyst by name and id (the id a tool takes), its book and whether it is paused, as its
 * line says them. The chat pinned to it read its id from a heading of its own until the ER-150 review.
 */
function briefHeading(a: BriefAnalyst): string {
  const who = `${a.name || "Research Analyst"}${a.id ? ` (${a.id})` : ""}`;
  const book = a.tradingEnvironment ? `, ${a.tradingEnvironment.toLowerCase()} book` : "";
  return `## Analyst: ${who}${book}${a.enabled === false ? ` (${PAUSED})` : ""}`;
}

function capText(v: unknown): string | null {
  const n = amount(v);
  if (n == null) return null;
  return `$${(n / 1e9).toFixed(n % 1e9 === 0 ? 0 : 1)}B`;
}

/**
 * The stocks it may cover, where its fence narrows them: its sectors when
 * they are some of the 11, its market-cap band when it has one, its
 * exclusions when it has any. An analyst with no fence prints none (every
 * sector listed is no fence). Measured: the three lines printed for an
 * unfenced analyst ("Sectors: …all 11…", "Market cap: no bound",
 * "Exclusions: (none)") changed three of six morning decisions (2026-11-18).
 */
export function fenceLines(analyst: UniverseAnalyst): string[] {
  const sectors = analyst.sectors ?? [];
  const narrows = sectors.length > 0 && !GICS_SECTORS.every((s) => sectors.includes(s));
  const lo = capText(analyst.marketCapMin);
  const hi = capText(analyst.marketCapMax);
  return [
    ...(narrows ? [`Sectors: ${sectors.join(", ")}`] : []),
    ...(lo != null || hi != null ? [`Market cap: ${lo ?? "no floor"} – ${hi ?? "no ceiling"}`] : []),
    ...(analyst.exclusionList?.length ? [`Exclusions: ${analyst.exclusionList.join(", ")}`] : []),
  ];
}

/** A standing rule on the analyst's Triggers tab, as the tool reads it from the stored row. */
export interface AnalystRule {
  id: string;
  action: string;
  predicate: unknown;
  trimPct?: number | null;
  rationale?: string | null;
}

/**
 * The analyst in full, for get_analysts: its brief, then the sell and watch rules on its Triggers tab, each in
 * the sentence its pill says (a stock's own trigger beats them, and the account's rules sit below).
 */
export function analystFull(analyst: BriefAnalyst, room: AnalystCapacity | null | undefined, rules: readonly AnalystRule[]): string {
  const tab = rules.length
    ? ["Triggers tab (every stock of this analyst inherits these; a stock's own trigger beats them):", ...rules.map((r) => `- ${sentenceOf(r)} (${r.id})${r.rationale ? `: ${oneLine(r.rationale)}` : ""}`)].join("\n")
    : "Triggers tab: no rules of its own; it inherits the account's.";
  return `${analystBrief(analyst, room)}\n\n${tab}`;
}
