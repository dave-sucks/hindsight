/** A company's legal ending, left off its name: "Salesforce, Inc." is Salesforce. */
const LEGAL = /[,.]?\s+(?:inc|incorporated|corp|corporation|co|company|companies|plc|n\.?v|b\.?v|s\.?a|ag|ltd|limited|holdings?|group|and)\.?$/i;
/**
 * Words a sentence uses for something other than a company: a name whose first word is one of these is matched whole
 * only, such a word is never a name's short word ("Materials" in "Applied Materials Is Up 31%" is not MP Materials),
 * and a name that is one of them alone ("Nasdaq") is matched by its ticker only.
 */
const COMMON = new Set(["general", "american", "united", "international", "national", "global", "first", "angel", "nasdaq", "dow", "new", "advanced", "applied", "digital", "materials"]);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * How a sentence names a stock by its company:
 * - its company name without the legal ending ("Palo Alto Networks"), or its first word of four letters or more, or
 *   of three with a digit ("Palo", "Lilly" for Eli Lilly, "Vernova" for GE Vernova, "A10" for A10 Networks), unless
 *   the name starts with a common word ("General Dynamics") or that word is one ("MP Materials");
 * - a name written as the company writes it, capital first ("Visa", not "student visa"; "Workday", not "a
 *   four-hour workday"), in any case after that ("PALO ALTO");
 * - its ticker as a word in capitals ("PANW"; one of one or two letters only as "(MU)", "$MU", "NYSE:MU", "MU Stock"
 *   or "MU Shares", since "MA" and "V" are also words).
 * Known miss, left as is: another company that shares a word with this one, capital and all ("Constellation Brands"
 * for Constellation Energy).
 */
export function namesIt(ticker: string, companyName: string | null): (text: string) => boolean {
  const t = ticker.toUpperCase();
  let name = (companyName ?? "").trim().replace(/^the\s+/i, "");
  for (let i = 0; i < 3 && LEGAL.test(name); i++) name = name.replace(LEGAL, "").trim();
  const words = name.split(/\s+/).filter(Boolean);
  const common = (w: string | undefined) => COMMON.has((w ?? "").toLowerCase().replace(/\W/g, ""));
  const short = words.find((w) => w.replace(/\W/g, "").length >= 4 || /^[A-Z](?=.*\d)\w{2}$/.test(w));
  const ordinary = words.length === 1 && common(words[0]);
  const names = [name, short && !common(words[0]) && !common(short) ? short : null].filter((x): x is string => !!x && x.length >= 3);
  const byName = names.map((n) => ({ re: new RegExp(`(?<![\\w-])${escape(n)}(?![\\w-])`, "gi"), first: n[0] }));
  // Capital first, unless the company writes its name lower-case first ("eBay").
  const written = (m: string, first: string) => m[0] === first || m[0] !== m[0].toLowerCase();
  const T = escape(t);
  const byTicker =
    t.length >= 3
      ? new RegExp(`(?<![\\w-])\\$?${T}(?![\\w-])`)
      : new RegExp(`\\(${T}\\)|\\$${T}(?![\\w-])|:${T}(?![\\w-])|(?<![\\w$:(-])${T} (?:Stock|Shares)(?![\\w-])`);
  return (text) => byTicker.test(text) || (!ordinary && byName.some(({ re, first }) => [...text.matchAll(re)].some((m) => written(m[0], first))));
}

/** Each stock's saved company name, for namesIt. A name that can't be read leaves the stock to its ticker. */
export async function companyNames(tickers: string[]): Promise<Map<string, string>> {
  const { prisma } = await import("@/lib/prisma");
  const rows = await Promise.resolve()
    .then(() => prisma.stockInfo.findMany({ where: { ticker: { in: tickers } }, select: { ticker: true, companyName: true } }))
    .catch(() => [] as { ticker: string; companyName: string }[]);
  return new Map(rows.map((r) => [r.ticker.toUpperCase(), r.companyName] as const));
}
