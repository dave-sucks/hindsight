/**
 * The cases: every stock we hold and every stock we watch, held then
 * watched, each once with its analyst, the first sentence of its belief and
 * its KPIs. The Market Reviewer reads each headline against what a case
 * hinges on (expert review 2.5-5). A holding's KPIs are sent whole; a
 * watch's without the sentence on when each is read (expert review F1-32:
 * the desk knows its positions cold and the watchlist in brief, and the
 * week's reports are their own fact, this_week). One read of its context,
 * "the_cases" (lib/agent/engine/parts.ts). Buy prices are the traders' business, not
 * the news desk's: the agents that trade read the stock table or their own
 * stocks (the_book).
 */
import { firstSentence } from "@/lib/portfolio/snapshot";
import { stripCitationTags } from "@/lib/thesis/clean-text";

export interface CaseRow {
  ticker: string;
  status: "HOLDING" | "WATCHING";
  /** The analyst that covers it. */
  analyst: string | null;
  belief: string | null;
  kpis: string[];
}

/**
 * A KPI without its closing sentence on when it is read ("… wrong under 45%. Read at each quarterly report."
 * ends at "45%."). Only a last sentence that opens with "Read" is taken off, whole; a KPI that says it any
 * other way is sent as written.
 */
export function withoutWhenRead(kpi: string): string {
  const starts = [...kpi.matchAll(/(?<=[.!?)]\s)Read\s/g)];
  const at = starts.length ? starts[starts.length - 1].index : -1;
  if (at <= 0) return kpi;
  const last = kpi.slice(at).trim();
  return firstSentence(last) === last ? kpi.slice(0, at).trimEnd() : kpi;
}

/** Each stock once, the held one when two analysts cover it, held then watched, each by ticker. */
export function casesText(rows: CaseRow[]): string {
  const one = new Map<string, CaseRow>();
  for (const r of rows) {
    const k = r.ticker.toUpperCase();
    if (!one.has(k) || (r.status === "HOLDING" && one.get(k)!.status !== "HOLDING")) one.set(k, r);
  }
  const all = [...one.values()].sort((a, b) => a.ticker.localeCompare(b.ticker));
  const clean = (xs: string[]) => xs.map((x) => stripCitationTags(x).trim()).filter(Boolean);
  const stock = (r: CaseRow) => [
    `- ${r.ticker.toUpperCase()}${r.analyst ? ` · ${r.analyst}` : ""} · ${firstSentence(stripCitationTags(r.belief ?? "")) ?? "no belief written"}`,
    ...clean(r.kpis).map((x) => `  - ${r.status === "WATCHING" ? withoutWhenRead(x) : x}`),
  ];
  const list = (title: string, rs: CaseRow[]) => [`${title} (${rs.length}):`, ...(rs.length ? rs.flatMap(stock) : ["- none"])].join("\n");
  return ["## The book, and what each case rests on", list("Holding", all.filter((r) => r.status === "HOLDING")), list("Watching", all.filter((r) => r.status === "WATCHING"))].join("\n");
}

/**
 * A cases text written before the watches were cut, as it is sent today: each KPI line of a stock listed
 * under "Watching (n):" loses its sentence on when it is read; the holdings and every other line stand. For
 * the replay of a saved day (scripts/hero-case.ts), whose text was sent whole. A day before expert review
 * 2.5-5 listed the stocks first and every stock's KPIs after, under the ticker alone: the first list says
 * which are watched.
 */
export function casesAsSentToday(text: string): string {
  const held = new Set<string>();
  const watched = new Set<string>();
  let list: "Holding" | "Watching" | null = null;
  let stock: string | null = null;
  return text
    .split("\n")
    .map((line) => {
      const head = /^(Holding|Watching) \(\d+\):$/.exec(line);
      if (head) list = head[1] as "Holding" | "Watching";
      else if (line.startsWith("## ")) list = null;
      const named = /^- ([A-Z][A-Z.]{0,6})(?: · |$)/.exec(line);
      if (named) {
        stock = named[1];
        if (list) (list === "Holding" ? held : watched).add(stock);
      }
      return line.startsWith("  - ") && stock != null && watched.has(stock) && !held.has(stock) ? withoutWhenRead(line) : line;
    })
    .join("\n");
}

/** The cases of one account's book (paper or live). Null when it can't be read. */
export async function loadCases(args: { accountId: string; environment: "PAPER" | "LIVE" }): Promise<string | null> {
  // Imported here so the text can be written in the browser and in tests with no database.
  const { prisma } = await import("@/lib/prisma");
  const theses = await prisma.thesis
    .findMany({
      where: { status: { in: ["HOLDING", "WATCHING"] }, researchRun: { agentConfig: { accountId: args.accountId, tradingEnvironment: args.environment } } },
      select: { ticker: true, status: true, coreBelief: true, kpis: true, researchRun: { select: { agentConfig: { select: { name: true } } } } },
      orderBy: [{ ticker: "asc" }, { id: "asc" }],
    })
    .catch(() => null);
  if (!theses) return null;
  return casesText(
    theses.map((t) => ({
      ticker: t.ticker,
      status: t.status === "HOLDING" ? "HOLDING" : "WATCHING",
      analyst: t.researchRun?.agentConfig?.name ?? null,
      belief: t.coreBelief,
      kpis: t.kpis ?? [],
    })),
  );
}
