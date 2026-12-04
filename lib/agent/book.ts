/**
 * The cases: every stock we hold and every stock we watch, held then
 * watched, each once with its analyst, the first sentence of its belief and
 * its KPIs. The Market Reviewer reads each headline against what a case
 * hinges on (expert review 2.5-5). One read of its context, "the_cases"
 * (lib/agent/engine/parts.ts). Buy prices are the traders' business, not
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
    ...clean(r.kpis).map((x) => `  - ${x}`),
  ];
  const list = (title: string, rs: CaseRow[]) => [`${title} (${rs.length}):`, ...(rs.length ? rs.flatMap(stock) : ["- none"])].join("\n");
  return ["## The book, and what each case rests on", list("Holding", all.filter((r) => r.status === "HOLDING")), list("Watching", all.filter((r) => r.status === "WATCHING"))].join("\n");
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
