/**
 * What a tool that acts answers with (ER-150, PR 4): the trade's line and the stock's line, in the words every other
 * reader of a trade and a stock gets them. The trade's line is `get_trades`' (`proposalLine`, from the facts
 * `tradeFactsFor` reads, lib/agent/proposal-facts-load.ts); the stock's is its row in the stock table, written as one
 * line (`stockLines`, lib/agent/stock-table.ts), after the change. On the page, the trade is `get_trades`' row
 * (`withTradeRows`) and the stock its row in the stock table, a table of one row (`withStockRow`).
 *
 * `withReplyLines` wraps a tool's factory: after the tool runs, it reads the order(s) the reply names (`orderId`,
 * `orderIds`) and the stock (`ticker`), and puts their lines on the reply's data (`trade_lines`, `stock_line`). It
 * changes nothing the tool did or decided; a line it can't read is left out. `actingText` is the model's text of a
 * trade tool's reply. When the reply made a card, the trade's line takes the place of the tool's own sentence, which
 * was the same trade in other words. Otherwise the tool's sentence comes first (a refusal says why and what to do
 * instead; "already waits" says no second card was made), then the line of any trade it names. Then the sizing's
 * lines and the stock's line.
 */
import type { ToolContext } from "@/lib/agent/tool-context";
import { tradeFactsFor } from "@/lib/agent/proposal-facts-load";
import { proposalLine, proposalsTable, type ProposalFacts } from "@/lib/agent/proposal-line";
import { loadStockTable } from "@/lib/agent/stock-table-load";
import { groupsOf, stockLines, tableOf, type StockTable } from "@/lib/agent/stock-table";
import type { ToolUIItem } from "@/lib/agent/tool-result";

type Envelope = { ok: boolean; summary?: string; data?: unknown };
type Data = Record<string, unknown>;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : []);

/** A reply that changed nothing: the tool refused, failed, or found nothing to do. */
function refused(d: Data): boolean {
  return d.success === false || d.ok === false || d.status === "FAILED";
}

type StockCtx = Pick<ToolContext, "userId" | "accountId" | "alpacaCreds" | "runEnvironment">;

/** The stock's row in the stock table after the change; null when it is no longer held or watched. */
async function stockTableFor(ticker: string, ctx: StockCtx): Promise<StockTable | null> {
  if (!ctx.accountId) return null;
  const table = await loadStockTable({ userId: ctx.userId, accountId: ctx.accountId, environment: ctx.runEnvironment ?? "PAPER", alpacaCreds: ctx.alpacaCreds, tickers: [ticker] });
  return table?.rows.length ? table : null;
}

/** The stock's line, as its row in the stock table reads after the change; null when it is no longer held or watched. */
export async function stockLineFor(ticker: string, ctx: StockCtx): Promise<string | null> {
  const table = await stockTableFor(ticker, ctx);
  return table ? (stockLines(table)[0] ?? null) : null;
}

/**
 * The page's rows of a reply on a stock (ER-150): the stock is its row in the stock table, a table of one row, the same
 * cells its line says. A sentence the reply wrote beside the stock's ticker stays as a sentence, without the ticker;
 * a reply with no rows of its own leads with its sentence. With no row for the stock (no longer held or watched),
 * the reply's rows are left as they are.
 */
export function withStockRow(d: Data, summary: string, table: StockTable | null): Data {
  const group = table ? groupsOf(table).find((g) => g.rows.length) : undefined;
  // A stock outside the book has no row: the reply's sentence is its row, never the ticker-beside-a-sentence fallback.
  if (!group) return Array.isArray(d.items) && d.items.length ? d : { ...d, items: [{ kind: "generic", text: summary }] };
  const ticker = group.rows[0].ticker.toUpperCase();
  const items = Array.isArray(d.items) ? (d.items as ToolUIItem[]) : [];
  const said = items.map((i): ToolUIItem => (i.kind === "ticker" && i.ticker.toUpperCase() === ticker ? { kind: "generic", text: i.tag ? `${i.tag[0].toUpperCase()}${i.tag.slice(1)}: ${i.text}` : i.text } : i));
  const lead = said.length ? said : summary.trim() ? [{ kind: "generic" as const, text: summary }] : [];
  return { ...d, items: [...lead, { kind: "table" as const, ...tableOf(group) }] };
}

/** The lines a reply gives: the trade(s) it names, unless it refused, and the stock; on the page, each trade's row, then the stock's. */
async function addLines(out: Envelope, args: Data, ctx: ToolContext): Promise<Envelope> {
  if (!out?.ok || ctx.dryRun || !out.data || typeof out.data !== "object") return out;
  const d = out.data as Data;
  const ids = [...strings(d.orderIds), ...(typeof d.orderId === "string" ? [d.orderId] : [])];
  const ticker = typeof d.ticker === "string" ? d.ticker : typeof args.ticker === "string" ? args.ticker : null;
  const [facts, table] = await Promise.all([
    ids.length && !refused(d) ? tradeFactsFor([...new Set(ids)], ctx).catch((): ProposalFacts[] => []) : Promise.resolve<ProposalFacts[]>([]),
    ticker ? stockTableFor(ticker, ctx).catch(() => null) : Promise.resolve(null),
  ]);
  const trade = facts.map((p) => proposalLine(p));
  const stock = table ? (stockLines(table)[0] ?? null) : null;
  // The trade's row first: it takes the place of the tool's own row on the stock, so no sentence is left of it; then the stock's.
  return { ...out, data: { ...withStockRow(withTradeRows(d, facts), out.summary ?? "", table), ...(trade.length ? { trade_lines: trade } : {}), ...(stock ? { stock_line: stock } : {}) } };
}

/**
 * The page's rows of a reply that names trades: each trade is `get_trades`' row (`proposalsTable`). A card is its
 * trade's row with Approve and Decline; any other reply's row on the stock (a fill, an order at the broker, a
 * withdrawal, the card that already waits) gives way to the trade's row. A reply that names none, or refused, keeps
 * its own rows.
 */
export function withTradeRows(d: Data, facts: readonly ProposalFacts[]): Data {
  if (!facts.length) return d;
  const items = Array.isArray(d.items) ? (d.items as ToolUIItem[]) : [];
  const byId = new Map(facts.map((p) => [p.id, p] as const));
  if (items.some((i) => i.kind === "proposal")) {
    return {
      ...d,
      items: items.map((i) => {
        const p = i.kind === "proposal" ? byId.get(i.orderId) : undefined;
        return p ? { ...i, ...proposalsTable([p]) } : i;
      }),
    };
  }
  const traded = new Set(facts.map((p) => p.symbol));
  const kept = items.filter((i) => !(i.kind === "ticker" && traded.has(i.ticker.toUpperCase())));
  return { ...d, items: [...kept, { kind: "table" as const, ...proposalsTable(facts) }] };
}

/** A tool factory whose replies carry the trade's line and the stock's line. */
export function withReplyLines<F extends (ctx: ToolContext) => object>(factory: F): F {
  return ((ctx: ToolContext) => {
    const built = factory(ctx) as { execute?: (args: unknown, opts: unknown) => Promise<unknown> };
    const run = built.execute;
    if (!run) return built;
    return Object.assign(built, { execute: async (args: unknown, opts: unknown) => addLines((await run(args, opts)) as Envelope, (args ?? {}) as Data, ctx) });
  }) as F;
}

/** The reply made a card: it draws one for the owner to answer. */
const madeCard = (d: Data) => Array.isArray(d.items) && d.items.some((i) => (i as { kind?: unknown })?.kind === "proposal");

/** A trade tool's reply as the model reads it: the tool's own sentence unless the trade's line says it, the trade's line, the sizing, the stock. */
export function actingText(result: Envelope): string | Envelope {
  if (!result.ok) return result;
  const d = (result.data ?? {}) as Data;
  const trade = refused(d) ? [] : strings(d.trade_lines);
  const said = typeof d.message === "string" && d.message.trim() ? d.message.trim() : (result.summary ?? "");
  const first = trade.length && madeCard(d) ? trade : [said, ...trade];
  return [...first, ...strings(d.sizing), ...(typeof d.stock_line === "string" ? [d.stock_line] : [])].filter(Boolean).join("\n");
}

type Item = { kind?: string; text?: string; ticker?: string; tag?: string; columns?: readonly string[]; rows?: ReadonlyArray<{ ticker?: string; cells: ReadonlyArray<string | { text: string }> }> };

/** One of the page's rows, in its words: a line, a stock's line, or a table's header and rows. A trade card is its trade's line instead. */
function itemLines(i: Item): string[] {
  const cell = (c: string | { text: string }) => (typeof c === "string" ? c : c.text);
  switch (i.kind) {
    case "generic":
      return i.text ? [i.text] : [];
    case "ticker":
      return [`${i.ticker}${i.tag ? ` ${i.tag}` : ""}: ${i.text ?? ""}`];
    case "table":
      // The page draws a row's stock in a leading column of its own; the header names it.
      return [[...((i.rows ?? []).some((r) => r.ticker) ? ["Stock"] : []), ...(i.columns ?? [])].join(" | "), ...(i.rows ?? []).map((r) => [r.ticker, ...r.cells.map(cell)].filter(Boolean).join(" | "))];
    default:
      return [];
  }
}

/**
 * Any other tool's reply as the model reads it (ER-150, T-48): the page's rows in their words when it has rows,
 * else its sentence; then its note (a refusal's why and what to do instead) and the stock's line. No raw data, and
 * nothing the rows already say.
 */
export function itemsText(result: Envelope): string | Envelope {
  if (!result.ok) return result;
  const d = (result.data ?? {}) as Data;
  // The stock's line says the stock's row (`withStockRow`): its one-row table is not said again.
  const stock = typeof d.stock_line === "string" && typeof d.ticker === "string" ? d.ticker.toUpperCase() : null;
  const items = (Array.isArray(d.items) ? (d.items as Item[]) : []).filter((i) => !(stock && i.kind === "table" && i.rows?.length === 1 && i.rows[0].ticker?.toUpperCase() === stock));
  const lines = items.length ? items.flatMap(itemLines) : [result.summary ?? ""];
  if (!lines.some((l) => l.trim())) lines.push(result.summary ?? "");
  for (const extra of [d.note, d.stock_line]) if (typeof extra === "string" && extra.trim() && !lines.includes(extra)) lines.push(extra);
  return lines.filter((l) => l.trim()).join("\n");
}
