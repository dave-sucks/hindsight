/**
 * Made-up account figures for a committed case (scripts/hero-cases/README.md,
 * "Account figures"). The repo is public, and a case cut from a run carries
 * the account as the run saw it: share counts, cash, equity, deposits, P&L,
 * the dollars at risk. A case not named local-* is written with every such
 * figure scaled by one factor, picked at random when the case is written and
 * kept nowhere, so the real ones can't be worked back. What a grade reads
 * stays: which stocks are held, each one's share of the account, how much is
 * cash, every price, percent and trigger level. An owner's own words on a
 * decline are left out unless the line already paraphrases them, and whoever
 * answered a card is "owner", never a user id.
 *
 * `caseToWrite` is the one way the cutter writes a case
 * (scripts/hero-case-from-run.ts); `madeUpAccount` is the rewrite.
 */

/** A committed case's mark: its account figures are made up. */
export const MADE_UP = "made up: every share count and account dollar figure scaled by one factor, not kept (lib/agent/yardstick/made-up-account.ts)";

/** A case kept on this machine only: it holds the live account as it was, and is never committed. */
export const isLocalCase = (name: string): boolean => name.startsWith("local-");

/** What the cutter writes for a case: a local one as it is, any other with made-up account figures and the mark. */
export function caseToWrite<T extends object>(name: string, c: T, factor: number = madeUpFactor()): T {
  if (isLocalCase(name)) return c;
  return { ...madeUpAccount(c, factor), accountFigures: MADE_UP };
}

/** A factor between 0.3 and 0.7, never 0.5: far enough from 1 that no figure keeps its size. */
export function madeUpFactor(): number {
  const f = 0.3 + Math.random() * 0.4;
  return Math.abs(f - 0.5) < 0.01 ? 0.43 : f;
}

// ── Numbers, by key ────────────────────────────────────────────────────────

/** Paths a figure is never an account's: chart numbers, trigger levels, a company's own numbers. */
const NOT_THE_ACCOUNT = /technicals|predicate|conditions|overrides|chart|street|financial|fundamental|metric|balance|income|insider|filing|earnings|estimate|consensus|holders?\b|institution/i;
const SHARE_KEYS = new Set(["qty", "quantity", "initialQty", "proposedQuantity", "filledQty", "shares"]);
const DOLLAR_KEYS = new Set([
  "cash", "buyingPower", "buying_power", "portfolioValue", "portfolio_value", "totalEquity", "deployedCapital", "contributed",
  "dayPnl", "unrealizedPnl", "unrealizedPL", "unrealized_pl", "realizedPnl", "marketValue", "market_value", "costBasis", "cost_basis",
  "notional", "maxPositionTotal", "tradeSize",
]);

function accountNumber(path: string[], key: string): "shares" | "dollars" | null {
  const where = path.join(".");
  if (NOT_THE_ACCOUNT.test(where) || NOT_THE_ACCOUNT.test(key)) return null;
  if (SHARE_KEYS.has(key)) return "shares";
  if (DOLLAR_KEYS.has(key)) return "dollars";
  const parent = path[path.length - 1] ?? "";
  if (key === "equity" && /savedRow|portfolio|capitalSummary|account/.test(where)) return "dollars";
  if (key === "value" && parent === "positions[]") return "dollars";
  if (key === "dollars" && /capitalSummary/.test(where)) return "dollars";
  if (["long", "net", "short"].includes(key) && parent === "exposure") return "dollars";
  return null;
}

const shares = (n: number, f: number): number => (n >= 1 ? Math.max(1, Math.round(n * f)) : n);
const dollars = (n: number, f: number): number => (Number.isInteger(n) ? Math.round(n * f) : Math.round(n * f * 100) / 100);

// ── Text ───────────────────────────────────────────────────────────────────

/** An amount: "114163", "1,624", "5,007.58"; never a sentence's comma after it. */
const AMOUNT = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
/** The amount ends here: no more digits ("$4" of "$4.9"), no company-size suffix ("$4.9 million"). */
const AMOUNT_END = String.raw`(?![\d]|[.,]\d|\s?(?:[BMbmk]\b|bn\b|million|billion|trillion))`;
const num = (s: string): number => Number(s.replace(/,/g, ""));

/** An amount written back as the original was: its commas and its cents. */
function money(raw: string, f: number): string {
  const v = num(raw) * f;
  const cents = /\.\d+$/.test(raw);
  const out = cents ? v.toFixed(2) : String(Math.round(v));
  if (!raw.includes(",") && num(raw) >= 1000) return out;
  const [whole, frac] = out.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? `.${frac}` : "");
}
function count(raw: string, f: number): string {
  const n = shares(num(raw), f);
  return raw.includes(",") ? n.toLocaleString("en-US") : String(n);
}

/** Someone else's shares (an insider's sale, a buyback): a company's, not the account's. */
const OTHERS_SHARES = /insider|director|officer|\bCEO\b|\bCFO\b|\bCOO\b|chief|holder|filed|Form 4|liquidated|purchases?|bought|acquired|repurchase|buyback|exercised/i;

/** A sentence about our shares or the position: its "down about $600" is the holding's, not the stock's move. */
const OUR_HOLDING = /\b(?:you (?:own|are|still own|still are)|we own|the position)\b/i;

/** A line written only about the account (a digest or the day's narrative): every amount in it is the account's, but a price. */
const ACCOUNT_PROSE = /Portfolio digest|deposit-adjusted P&L|The portfolio closed today/;
const PRICE_BEFORE = /(?:\bat|\bto|\bnear|\baround|\babout|\bbelow|\babove|\bfrom|\bunder|\bover|\btarget) (?:about |roughly |around )?$/;

/** What stands where an owner's own words were. */
const LEFT_OUT = "(the owner's words, left out of a committed case)";
/** An owner's note as an Activity line has it (lib/agent/stock-context.ts), its words to the line's end or a written "\n" or "\"". */
const OWNER_NOTE = /(Note by the owner, [A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} [AP]M(?: at \$[\d,.]+)?: )(?!\(paraphrased\))(?:(?!\\[n"])[^\n])+/g;
/** Already not the owner's own words: a paraphrase, or left out. */
const NOT_THE_WORDS = /paraphrased|left out of a committed case/i;

function madeUpLine(line: string, f: number, prose: boolean): string {
  let s = line;
  // An owner's own words on a decline: the paraphrase stays, the words don't.
  // They end at the line's end, or where text written inside a string ends (a written "\n" or "\"").
  s = s.replace(/(Declined [^\n]{0,60}? by (?:you|the owner), [A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} [AP]M(?: at \$[\d,.]+)?: )(?!\(paraphrased\))(?:(?!\\[n"])[^\n])+/, `$1${LEFT_OUT}`);
  // Share counts, in one pass so none is scaled twice: "from 359 to 300 shares", "359→300 shares", "31 shares", "14 sh",
  // and the portfolio read's "14sh" (get-portfolio-context.ts).
  const line0 = s;
  s = s.replace(
    /\bfrom (\d[\d,]*) to (\d[\d,]*)( (?:shares?|sh)\b)|\b(\d[\d,]*)(\s?(?:→|->)\s?)(\d[\d,]*)( (?:shares?|sh)\b)|(?<![\w.,−-])(\d[\d,]*)( (?:shares?|sh)\b|sh\b)/g,
    (all: string, a?: string, b?: string, w1?: string, c?: string, arrow?: string, d?: string, w2?: string, n?: string, w3?: string, at?: number) => {
      if (a && b) return `from ${count(a, f)} to ${count(b, f)}${w1}`;
      if (c && d) return `${count(c, f)}${arrow}${count(d, f)}${w2}`;
      if (!n || num(n) >= 1000) return all;
      const before = line0.slice(Math.max(0, (at ?? 0) - 90), at).replace(/&amp;/g, "&");
      return OTHERS_SHARES.test(before.split(/[.;]\s/).pop() ?? before) ? all : `${count(n, f)}${w3}`;
    },
  );
  // A proposal's count, as a trade tool's reply says it (proposedLine, maybe-await-approval.ts: "Proposed selling 40 MU at
  // about …") and as an expired card's reason once did ("Proposed 40 MU (CLOSE) — …").
  s = s.replace(/\b(Proposed (?:shorting|buying back|buying|adding|selling|trimming) )(\d[\d,]*)(?= [A-Z][A-Z.]{0,5}\b)/g, (_all, words: string, n: string) => `${words}${count(n, f)}`);
  s = s.replace(/\b(Proposed )(\d[\d,]*)(?= [A-Z][A-Z.]{0,5} \((?:OPEN|ADD|CLOSE|PARTIAL_CLOSE)\))/g, (_all, words: string, n: string) => `${words}${count(n, f)}`);
  // A stock table's waiting cell: "sell 38".
  if (s.includes(" | ") || /^(?:sell|buy|trim|add) \d+$/.test(s)) s = s.replace(/\b(sell|buy|trim|add) (\d[\d,]*)\b(?!\s?%)/g, (_m, v: string, n: string) => `${v} ${count(n, f)}`);
  if (prose) return proseAmounts(s, f);
  // The account's own formats: the snapshot, the portfolio read, the sizing line, the rooms.
  const m = (re: RegExp) => (s = s.replace(re, (all: string, ...g: unknown[]) => {
    let out = all;
    for (const v of g.slice(0, -2)) if (typeof v === "string" && /^\d/.test(v)) out = out.replace(`$${v}`, () => `$${money(v, f)}`);
    return out;
  }));
  m(new RegExp(String.raw`Value \$(${AMOUNT}) · cash \$(${AMOUNT})`, "g"));
  m(new RegExp(String.raw`\([+−-]\$(${AMOUNT})\)`, "g"));
  m(new RegExp(String.raw`on \$(${AMOUNT}) put in`, "g"));
  m(new RegExp(String.raw`shares? at \$[\d,.]+ = \$(${AMOUNT})`, "g"));
  m(new RegExp(String.raw`\bvalue \$(${AMOUNT})`, "g"));
  m(new RegExp(String.raw`\$(${AMOUNT}) (?:cash|buying power)\b`, "g"));
  m(new RegExp(String.raw`buying power of \$(${AMOUNT})`, "g"));
  m(new RegExp(String.raw`of \$(${AMOUNT}) ×`, "g"));
  m(new RegExp(String.raw`= \$(${AMOUNT}) at risk`, "g"));
  m(new RegExp(String.raw`shares \(\$(${AMOUNT})\)`, "g"));
  m(new RegExp(String.raw`\bP&L [+−-]?\$(${AMOUNT})`, "g"));
  // The holding, its floor and the trades waiting on it, as the row says them (row-for-model.ts, floor-risk.ts, position-sizing.ts).
  m(new RegExp(String.raw`\), worth \$(${AMOUNT})`, "g"));
  m(new RegExp(String.raw`(?:keeps|loses) \$(${AMOUNT}) (?:of gain|from cost)`, "g"));
  m(new RegExp(String.raw`\bAll \$(${AMOUNT}) of the`, "g"));
  m(new RegExp(String.raw`of the \$(${AMOUNT}) account`, "g"));
  m(new RegExp(String.raw`\blose \$(${AMOUNT}) —`, "g"));
  m(new RegExp(String.raw`\bsh \(\$(${AMOUNT})`, "g"));
  m(new RegExp(String.raw`\$(${AMOUNT}) (?:less|more) on these shares`, "g"));
  m(new RegExp(String.raw`holding is worth \$(${AMOUNT})`, "g"));
  m(new RegExp(String.raw`in one stock is \$(${AMOUNT})`, "g"));
  // A holding's gain and its move on the day (openPositionWords, position-line.ts): "worth $21,700 (+$3,100, -$420 on the day)".
  m(new RegExp(String.raw`\([+−-]\$(${AMOUNT}), [+−-]\$(${AMOUNT}) on the day\)`, "g"));
  // What a sale or a sold position made (position-line.ts): "sold 25 sh Dec 2 at $105.00, made +$125 (+5.0%)", "lost $90".
  m(new RegExp(String.raw`\b(?:made \+|lost )\$(${AMOUNT})${AMOUNT_END}`, "g"));
  // How far a holding is over its analyst's most in one stock (openPositionWords, position-line.ts): "$2,000 over this analyst's $10,000 most in one stock".
  m(new RegExp(String.raw`\$(${AMOUNT}) over this analyst's \$(${AMOUNT}) most in one stock`, "g"));
  // A closed trade's result, as older recorded reads wrote it: "2026-10-14 +$443 (+3.8%)", "(held 12d) → −$2,290 (-14.3%)".
  m(new RegExp(String.raw`(?:\d{4}-\d{2}-\d{2}|→) [+−-]\$(${AMOUNT})`, "g"));
  // The same in sentences (expert review F2-5): "42 days later, +$418 (+6.6%), its floor sold it."; "PEAD Specialist, closed Aug 31, 2026, −$675 (−5.1%)."
  m(new RegExp(String.raw`, [+−-]\$(${AMOUNT})${AMOUNT_END}(?= \([+−-]?[\d.]+%\)|, |[.;]|$)`, "gm"));
  // The tool row's chip: "Prior coverage: 2 prior trades +$1,240 net".
  m(new RegExp(String.raw`prior trades? [+−-]\$(${AMOUNT}) net`, "g"));
  // A sale's result (sold-review.ts): "Sold Nov 30 at $250.00 for −$300 (−1.2%)". The price before it is not in the match.
  m(new RegExp(String.raw`(?<=\bSold [^;\n]{0,40}? for )[+−-]\$(${AMOUNT})${AMOUNT_END}`, "g"));
  // The same reply's dollars: "… 40 MU at about $700.00, $28,000, up 1.0% from our $693.00: a $280 gain on these shares".
  m(new RegExp(String.raw`(?<=\bProposed [a-z ]{6,13}[\d,]+ [A-Z][A-Z.]{0,5} at about \$[\d,.]+, )\$(${AMOUNT})${AMOUNT_END}`, "g"));
  m(new RegExp(String.raw`\ba \$(${AMOUNT}) (?:gain|loss) on these shares`, "g"));
  // What the floors risk, and a holding with none (portfolio-risk.ts): "would lose 5.0% ($6,000)", "MU, about $20,000 held".
  m(new RegExp(String.raw`would lose [\d.]+% \(\$(${AMOUNT})\)`, "g"));
  m(new RegExp(String.raw`\babout \$(${AMOUNT}) held\b`, "g"));
  m(new RegExp(String.raw`Trade size \$(${AMOUNT}); most in one stock \$(${AMOUNT})`, "g"));
  // The holding's gain or loss in an agent's own sentence: "You own 30 shares, down about $600", "you are down about $1,000 on
  // 200 shares", "the position was up about $800". Only where the sentence is about our shares or the position: a stock's
  // own move ("MU is down about $40 today") is a price.
  s = s.replace(new RegExp(String.raw`\b((?:down|up) (?:about |roughly |around |~)?)\$(${AMOUNT})${AMOUNT_END}(?! (?:a|per) share)`, "g"), (all: string, words: string, v: string, at: number, whole: string) => {
    const start = whole.lastIndexOf(". ", at) + 1;
    const end = whole.indexOf(". ", at);
    const sentence = whole.slice(start, end < 0 ? whole.length : end);
    return OUR_HOLDING.test(sentence) ? `${words}$${money(v, f)}` : all;
  });
  s = s.replace(new RegExp(String.raw`((?:largest|Biggest): )((?:[A-Z][A-Z.]{0,5} \$${AMOUNT}(?:, )?)+)`, "g"), (_all, head: string, list: string) =>
    head + list.replace(new RegExp(String.raw`\$(${AMOUNT})`, "g"), (_x, v: string) => `$${money(v, f)}`));
  return s;
}

/** A digest of the account: every amount but a price ("at $41", "cut to $41") and a company's billions. */
function proseAmounts(line: string, f: number): string {
  return line.replace(new RegExp(String.raw`([+−-]?)\$(${AMOUNT})${AMOUNT_END}`, "g"),(all: string, sign: string, v: string, at: number, whole: string) => {
    const before = whole.slice(Math.max(0, at - 24), at);
    if (num(v) < 10000 && PRICE_BEFORE.test(before) && !/P&L to $/.test(before)) return all;
    return `${sign}$${money(v, f)}`;
  });
}

/** Text, line by line; a line that is a JSON object (the book's rows under its heading) is read as one. */
function madeUpText(text: string, f: number, prose: boolean, path: string[]): string {
  const lines = text.split("\n");
  const asProse = prose || ACCOUNT_PROSE.test(text);
  return lines.map((line) => (lines.length > 1 ? madeUpJsonString(line, f, path) : null) ?? madeUpLine(line, f, asProse)).join("\n");
}

// ── The walk ───────────────────────────────────────────────────────────────

/** Who answered a card: a case says "owner", never the owner's user id. */
const ANSWERED_BY = new Set(["rejectedBy", "approvedBy"]);
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A JSON object written as a string (a fact, a row): read, made up and written back in its own layout, or left alone when nothing in it changed. */
function madeUpJsonString(text: string, f: number, path: string[]): string | null {
  if (!/^\s*[[{]/.test(text)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const after = walk(parsed, f, path);
  if (JSON.stringify(after) === JSON.stringify(parsed)) return text;
  const indent = /^\{\n( +)"/.exec(text)?.[1]?.length ?? /^\[\n( +)/.exec(text)?.[1]?.length;
  return JSON.stringify(after, null, indent);
}

function walk(o: unknown, f: number, path: string[]): unknown {
  if (Array.isArray(o)) {
    const at = path.length ? [...path.slice(0, -1), `${path[path.length - 1]}[]`] : ["[]"];
    return o.map((v) => walk(v, f, at));
  }
  if (o && typeof o === "object") {
    const out: Record<string, unknown> = {};
    // An owner's decline as Activity keeps it (PROPOSAL_REJECTED, lib/proposals/execute.ts): the reason is the owner's own words.
    const declined = (o as Record<string, unknown>).type === "PROPOSAL_REJECTED";
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (typeof v === "number") {
        const kind = accountNumber(path, k);
        out[k] = kind === "shares" ? shares(v, f) : kind === "dollars" ? dollars(v, f) : v;
      } else if (typeof v === "string" && v && ((declined && k === "rationale") || (k === "userMessage" && path.includes("proposal")))) {
        out[k] = NOT_THE_WORDS.test(v) ? walk(v, f, [...path, k]) : LEFT_OUT;
      } else if (typeof v === "string" && declined && k === "summary") {
        // "Rejected CLOSE proposal on KEYS — "the first 80 characters of the words"": kept only where it quotes a paraphrase.
        const reason = (o as Record<string, unknown>).rationale;
        const paraphrase = typeof reason === "string" && NOT_THE_WORDS.test(reason) ? reason : null;
        out[k] = walk(v.replace(/ — "([\s\S]*)"$/, (said: string, quoted: string) => (paraphrase?.startsWith(quoted) ? said : ` — ${LEFT_OUT}`)), f, [...path, k]);
      } else if (typeof v === "string" && ANSWERED_BY.has(k) && USER_ID.test(v)) {
        out[k] = "owner";
      } else out[k] = walk(v, f, [...path, k]);
    }
    return out;
  }
  if (typeof o === "string") {
    const key = path[path.length - 1] ?? "";
    const made = madeUpJsonString(o, f, path) ?? madeUpText(o, f, /portfolio_digest|narrative/.test(key), path);
    // The book the cutter read raw is the cut day's (scripts/hero-case-from-run.ts): the owner's notes in it are left out too.
    return path[0] === "promptArgs" && path[1] === "book" ? made.replace(OWNER_NOTE, `$1${LEFT_OUT}`) : made;
  }
  return o;
}

/** The case with every account figure scaled by `factor` (shares rounded, at least 1) and an owner's own words left out. */
export function madeUpAccount<T>(c: T, factor: number): T {
  return walk(c, factor, []) as T;
}
