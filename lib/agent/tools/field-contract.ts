/**
 * field-contract.ts — every field the model can pass to a write tool, and
 * what kind of thing it is. One row per field. `field-contract.test.ts`
 * holds the tools to it.
 *
 * Why. On 2026-09-25 PLTR's buy died because place_trade offered the model a
 * size field, the model typed a number, the tool refused it, and the run
 * ended. Four theses died because the writer's schema let the model invent
 * a trigger kind and a length cap refused the rest. The same question was
 * behind every one: for this field, who decides — the code or the model —
 * and if the model, from what list, under which rule, stated where?
 *
 * The four answers, and what the test checks for each:
 *
 *   COMPUTED  The app owns the value. The field must NOT be in the schema a
 *             run sees (a run cannot type it wrong); it may exist for the
 *             principal's chat, where the principal's number is honored.
 *   CHOSEN    The model picks from a closed list. The wire schema must be an
 *             enum / const / boolean — never a free string.
 *   JUDGED    The model's number, date or plan under a rule the tools
 *             enforce. The rule is named here. A mode whose prompt states it
 *             declares a marker (the text the prompt must keep); a mode whose
 *             tool description and refusal carry the rule needs no marker.
 *             A refusal names the bound and the next legal move.
 *   IDENTITY  A reference to something that exists (a thesis id, a ticker,
 *             a trigger id). A wrong one is refused by name.
 *   TEXT      Prose the model writes (a rationale, bullets). No rule; no
 *             length cap — a cap refuses research over trivia.
 *   CARRIED   Structured research the writer copies through unchanged.
 *
 * A field that is not in this registry fails the suite: a new field cannot
 * ship without an answer to the question. A COMPUTED field that shows up in
 * a run's schema fails. A CHOSEN field that is a string fails. A JUDGED
 * field whose rule a mode declares a marker for, and whose prompt drops that
 * marker, fails.
 */

export type FieldKind = "COMPUTED" | "CHOSEN" | "JUDGED" | "IDENTITY" | "TEXT" | "CARRIED";

/** The prompts a rule can be stated in. */
export type PromptName = "daily" | "tactical" | "chat" | "writer";

/** A rule the tools enforce, and the words each prompt uses to state it. */
export interface Rule {
  /** What the rule is, in product words. */
  says: string;
  /** Where the refusal comes from, and that its message names the fix. */
  refusal: string;
  /**
   * Text that must appear in each prompt that states the rule. A prompt
   * with no marker does not state it: the tool's refusal carries the rule
   * (step 3 of docs/plans/AGENT_ARCHITECTURE.md deleted the restatements
   * the code already enforces).
   */
  markers: Partial<Record<PromptName, string>>;
}

const RULE_DEFS = {
  RATCHET: {
    says: "A protective level on a held stock only moves toward more protection. Only the principal lowers one.",
    refusal: "protective_level_locked — names the level, the direction, and that the rest of the update lands.",
    // The morning and trigger runs read it on edit_triggers' description and
    // in the refusal; their prompts no longer say it a third time.
    markers: { chat: "only tighten" },
  },
  SALE_SIDE: {
    says: "A holding's sale sits on the far side of the price: below it for a LONG, above it for a SHORT. place_trade refuses one at or past the price or the expected entry.",
    refusal: "the sale is past the price — names the sale, the price and the side it must sit on.",
    // The morning run reads it on place_trade's sell_if_below ("sells below this price (a SHORT covers above it)")
    // and in the refusal; its text no longer says it a third time (expert review 5.3-4).
    markers: { chat: "sale on the far side of the price" },
  },
  EVENT_DATE: {
    says: "The event date is a day the company or a regulator set, in the company's newest statement; a guided window is no date and stays out (expert review 5.5-12). A filing fills a missing date; a disagreement is written on the row, never overwritten.",
    refusal: "none — a wrong date is not refused; it is noted.",
    markers: {},
  },
  TRIGGER_SHAPE: {
    says: "A trigger's kind is one of the evaluator's kinds, by name. An unknown kind is coerced or dropped with a note; a sale on a watch is refused with the fix (STOP_WATCHING).",
    refusal: "the action's refusal — names the action that fits the stock.",
    markers: {},
  },
} as const satisfies Record<string, Rule>;

export type RuleId = keyof typeof RULE_DEFS;
export const RULES: Record<RuleId, Rule> = RULE_DEFS;

export interface FieldContract {
  field: string;
  kind: FieldKind;
  /** JUDGED only: the rule the tools enforce on it. */
  rule?: RuleId;
  /** COMPUTED only: the principal's chat may still carry it (for suggest_config: the editor, on the owner's words). */
  principalOnly?: boolean;
  /** Why it is what it is, or what should change. */
  note?: string;
}

const f = (field: string, kind: FieldKind, extra: Omit<FieldContract, "field" | "kind"> = {}): FieldContract => ({ field, kind, ...extra });

/** The thesis body the writer copies through, the same on record and update. */
const RESEARCH_BLOCKS: FieldContract[] = [
  "bear_case",
].map((k) => f(k, "CARRIED", { note: "A research section, copied from the writer's note." }));

const BELIEF: FieldContract[] = [
  f("core_belief", "TEXT"),
  f("kpis", "TEXT"),
  f("outlook", "CHOSEN"),
  f("opinion", "TEXT", { note: "The full view at today's price. No cap." }),
  f("conviction", "CHOSEN"),
  f("conviction_rationale", "TEXT", { note: "No cap: a 401-character rationale once threw away a thesis." }),
  f("setup_id", "CHOSEN"),
  f("catalyst_date", "JUDGED", { rule: "EVENT_DATE" }),
];

export const FIELD_CONTRACT: Record<string, FieldContract[]> = {
  place_trade: [
    f("ticker", "IDENTITY"),
    f("direction", "COMPUTED", { note: "The stock's research says long or short; the tool reads it (expert review 4.1)." }),
    f("entry_price", "COMPUTED", { note: "The live quote, read by the tool; it sizes the buy. An Auto buy passes the fire's price." }),
    // The holding's sale comes with the buy (2026-11-16): a watch's line ends the watch and is never the sale.
    f("sell_if_below", "JUDGED", { rule: "SALE_SIDE", note: "Below the price for a LONG; decides when we sell and sizes nothing; the pending position holds it, and the fill writes it as Sell if below." }),
    f("sell_reason", "TEXT", { note: "The note on the holding's Sell if below line." }),
    f("thesis_id", "IDENTITY"),
    f("entry_rationale", "COMPUTED", { principalOnly: true, note: "A run's note on the stock is the buy's reason (auto-writeup.ts); the chat's words are honored." }),
    f("size", "CHOSEN", { note: "full or half of the analyst's trade size (g-sizing-ways): the analyst's strategy and the playbook say which; code computes the dollars. Optional in the chat, required in a run." }),
    f("notional", "COMPUTED", { principalOnly: true, note: "The analyst's trade size, full or half, capped by most in one stock (g-sizing-ways). The principal's number is honored with a line." }),
    f("shares", "COMPUTED", { principalOnly: true, note: "As notional." }),
  ],
  sell: [
    f("ticker", "IDENTITY"),
    f("percent", "JUDGED", { note: "1–100 of the holding; left out, all of it, or on a run a trim woke, that trim's size." }),
    f("note", "COMPUTED", { principalOnly: true, note: "A run's note on the stock is the sale's reason (auto-writeup.ts); the chat's words are honored." }),
  ],
  add: [
    f("ticker", "IDENTITY"),
    f("notional", "COMPUTED", { principalOnly: true, note: "An add is half the analyst's trade size, trimmed to the room under most in one stock (g-sizing-ways)." }),
    f("note", "COMPUTED", { principalOnly: true, note: "A run's note on the stock is the add's reason (auto-writeup.ts)." }),
  ],
  edit_triggers: [
    f("thesis_id", "IDENTITY"),
    f("add", "JUDGED", { rule: "TRIGGER_SHAPE" }),
    f("edit", "JUDGED", { rule: "TRIGGER_SHAPE" }),
    f("remove", "IDENTITY", { note: "A wrong id is refused by id; the rest of the call lands." }),
    f("setup_id", "CHOSEN"),
  ],
  propose_move: [
    f("ticker", "IDENTITY"),
    f("analyst", "IDENTITY", { note: "By name or id, among the analysts trading the holding's book; one that doesn't is refused with the list." }),
    f("playbook", "CHOSEN", { note: "A suggestion for the new analyst's Writer; one not on that analyst's list is left out of the suggested settings, and the reply says so." }),
  ],
  set_conviction: [f("thesis_id", "IDENTITY"), f("conviction", "CHOSEN"), f("conviction_rationale", "TEXT"), f("outlook", "CHOSEN"), f("opinion", "TEXT")],
  set_catalyst_date: [f("thesis_id", "IDENTITY"), f("catalyst_date", "JUDGED", { rule: "EVENT_DATE" })],
  stop_watching: [f("thesis_id", "IDENTITY"), f("reason", "TEXT")],
  watch_again: [f("thesis_id", "IDENTITY")],
  pass_on_stock: [f("ticker", "IDENTITY"), f("reason", "TEXT"), f("analyst_id", "IDENTITY", { note: "Only on the chat with no analyst pinned; one not on the account is refused by name." })],
  record_thesis: [
    f("ticker", "IDENTITY"),
    f("company_name", "CARRIED"),
    f("direction", "CHOSEN"),
    f("reasoning_summary", "TEXT"),
    ...BELIEF,
    f("current_price", "CARRIED", { note: "The price the research was done at; the writer passes it. Candidate for COMPUTED." }),
    f("parent_thesis_id", "IDENTITY"),
    f("source_kind", "CHOSEN"),
    f("source_rationale", "TEXT"),
    f("triggers", "JUDGED", { rule: "TRIGGER_SHAPE" }),
    f("acknowledge_prior_exit", "TEXT", { note: "A phrase that satisfies a gate. Deletion candidate." }),
    ...RESEARCH_BLOCKS,
  ],
  update_thesis: [
    f("thesis_id", "IDENTITY"),
    f("rationale", "TEXT"),
    f("trigger_id", "IDENTITY"),
    f("price_at_time", "CARRIED", { note: "Candidate for COMPUTED: the app knows the price." }),
    ...BELIEF,
    f("direction", "CHOSEN"),
    f("add_triggers", "JUDGED", { rule: "TRIGGER_SHAPE" }),
    f("edit_triggers", "JUDGED", { rule: "TRIGGER_SHAPE" }),
    f("remove_trigger_ids", "IDENTITY", { note: "A wrong id is refused by id; the rest of the call lands." }),
    f("playbook_off_ids", "COMPUTED", { note: "The Writer's save fills it: the old playbook's watch triggers when the playbook changes." }),
    f("change_status", "CHOSEN"),
    ...RESEARCH_BLOCKS,
    f("kpis_struck", "TEXT", { note: "Each old KPI left out of kpis, with why: one Activity line each. One left out with no reason is named in the reply; nothing is refused (g-kpi-dropped)." }),
    f("verdict", "JUDGED", { note: "STRONGER / UNCHANGED / WEAKER / BROKEN, a string on the wire: a wrong word comes back by name and the rest of the call lands." }),
    f("answers_update_id", "IDENTITY", { note: "A line on this stock; a wrong id comes back by name and the rest of the call lands." }),
  ],
  dispatch_thesis_research: [
    f("ticker", "IDENTITY"),
    f("analyst_id", "IDENTITY"),
    f("brief", "TEXT", { note: "Why this stock, what the sender found, whose idea it is and its own view. Code finds the thesis by the stock; the Writer picks the playbook." }),
    f("source_link", "CARRIED", { note: "The link the idea came from. The thesis keeps it as its source." }),
  ],
  /** The writer's own submit tool — the decision, before the save. */
  submit_thesis: [
    f("direction", "CHOSEN"),
    f("rationale", "TEXT"),
    f("company", "TEXT"),
    f("bear_case", "TEXT", { note: "Plain lines, saved as the stock's bear case." }),
    ...BELIEF,
    f("kpis_struck", "TEXT", { note: "Each old KPI left out of kpis, with why: one Activity line each. One left out with no reason is named in the reply; nothing is refused (g-kpi-dropped)." }),
    f("prior_exit_acknowledgment", "TEXT", { note: "A phrase that satisfies a gate. Deletion candidate." }),
    f("triggers", "JUDGED", { rule: "TRIGGER_SHAPE" }),
    f("add_triggers", "JUDGED", { rule: "TRIGGER_SHAPE" }),
    f("edit_triggers", "JUDGED", { rule: "TRIGGER_SHAPE" }),
    f("remove_trigger_ids", "IDENTITY"),
  ],
  write_note: [
    f("thesis_id", "IDENTITY"),
    f("ticker", "IDENTITY", { note: "A run's stock; code finds its thesis (thesisOfTicker): the analyst's open one, or refused with what to do instead." }),
    f("analyst", "IDENTITY", { note: "A run across the account names whose stock when two analysts have it." }),
    f("note", "TEXT"),
    f("verdict", "JUDGED", { note: "STRONGER / UNCHANGED / WEAKER / BROKEN. A look's note without one, or one its outlook contradicts, comes back whole with what to send (lib/agent/thesis-review.ts)." }),
    f("conviction", "CHOSEN", { note: "Any move sends its reason (conviction_rationale); which way it moves on a verdict is the analyst's judgment (conviction.md)." }),
    f("conviction_rationale", "TEXT"),
    f("outlook", "CHOSEN", { note: "One of five, very bullish to very bearish; may change on any verdict, always with the opinion." }),
    f("opinion", "TEXT", { note: "The rewritten opinion. Required with a BROKEN verdict and with a changed outlook (lib/agent/thesis-review.ts); otherwise sent when the review changed the analyst's call." }),
    f("answers_update_id", "IDENTITY", { note: "A line on this stock; a wrong id comes back by name and the note lands." }),
    f("trigger_id", "IDENTITY"),
    f("tickers", "IDENTITY"),
    f("analyst_id", "IDENTITY"),
    f("whole_account", "CHOSEN"),
    f("pinned_until", "JUDGED", { note: "At most two weeks; a later date is moved in and said (shared-notes.server.ts)." }),
    f("about_date", "TEXT"),
  ],
  /** A change suggested to the owner, kept on the run with its button (lib/agent/tools/suggest-change.ts); it changes nothing. */
  suggest_change: [
    f("analyst", "IDENTITY", { note: "By name or id; a miss names the analysts there are. Exactly one of the four targets, or refused with what to send." }),
    f("playbook", "IDENTITY", { note: "By name or id; a miss names the playbooks there are." }),
    f("discovery_agent", "IDENTITY", { note: "By name or id; a miss names the discovery agents there are." }),
    f("account", "CHOSEN", { note: "settings or triggers: the page the change is made on." }),
    f("now", "TEXT"),
    f("to", "TEXT"),
    f("why", "TEXT"),
  ],
  /** A read the tools plan reshaped (docs/plans/TOOLS.md, PR 1): its filters, each a closed list, an identity or a date. */
  /** ER-150, PR 3: list_proposals, one read of the trades; the positions design, PR 4: orders only, a position's by its id. */
  get_trades: [
    f("stage", "CHOSEN", { note: "The Order model's own values (ORDER_STATUSES, lib/agent/proposal-line.ts) and all." }),
    f("intent", "CHOSEN", { note: "The Order model's own values (ORDER_INTENTS)." }),
    f("since", "JUDGED", { note: "A New York date, YYYY-MM-DD; the schema refuses any other shape." }),
    f("until", "JUDGED", { note: "As since." }),
    f("ticker", "IDENTITY"),
    f("position", "IDENTITY", { note: "A position's id, as get_positions gives it." }),
    f("analyst", "IDENTITY", { note: "By name or id; a miss names the analysts there are." }),
    f("playbook", "IDENTITY", { note: "By name or id; a miss names the playbooks there are." }),
    f("detail", "CHOSEN"),
    f("group", "CHOSEN", { note: "analyst, playbook or stage: the totals instead of a line each, up to 500 trades." }),
    f("limit", "JUDGED", { note: "1 to 100, default 50; the reply says how many more and how to narrow." }),
  ],
  /** The positions design, PR 4: the positions, open or sold (read_trade_results' closed trades are its sold ones). */
  get_positions: [
    f("status", "CHOSEN", { note: "open, sold or both." }),
    f("ticker", "IDENTITY"),
    f("analyst", "IDENTITY", { note: "By name or id; a miss names the analysts there are." }),
    f("playbook", "IDENTITY", { note: "By name or id; a miss names the playbooks there are." }),
    f("since", "JUDGED", { note: "A New York date, YYYY-MM-DD: the day bought for an open one, the day sold for a sold one." }),
    f("until", "JUDGED", { note: "As since." }),
    f("detail", "CHOSEN"),
    f("group", "CHOSEN", { note: "analyst or playbook: the totals instead of a row each." }),
    f("limit", "JUDGED", { note: "Sold ones, 1 to 50, default 10; every open one is listed." }),
  ],
  /** The account agents' write-ups (lib/agent/writeups.ts). */
  get_writeups: [
    f("agent", "IDENTITY", { note: "An agent that keeps a write-up, by name or id; a miss names the ones that do." }),
    f("since", "JUDGED", { note: "A New York date, YYYY-MM-DD." }),
    f("limit", "JUDGED", { note: "1 to 10, default 1." }),
  ],
  get_market_context: [f("detail", "CHOSEN", { note: "line, the market's numbers; full adds the industry funds against the S&P." })],
  /** The discovery agents and their graded picks, as the Agents page reads them. */
  get_discovery: [
    f("agent", "IDENTITY", { note: "A discovery agent by name or id; a miss names them." }),
    f("since", "JUDGED", { note: "A New York date, YYYY-MM-DD." }),
    f("detail", "CHOSEN"),
    f("limit", "JUDGED", { note: "One agent's picks, 1 to 100, default 30; the reply says how many more." }),
  ],
  /** The playbooks as Settings → Playbook shows them. */
  get_playbooks: [
    f("names", "IDENTITY", { note: "Playbooks by name or id; a miss names the playbooks there are." }),
    f("analyst", "IDENTITY", { note: "By name or id; a miss names the analysts there are." }),
    f("stock", "IDENTITY", { note: "A ticker; one we have no thesis on is said so." }),
  ],
  /** The headlines on stocks (lib/agent/tools/get-news.ts, the one read). */
  get_news: [
    f("tickers", "IDENTITY"),
    f("ours", "CHOSEN", { note: "true for every stock we hold and watch." }),
    f("situation", "IDENTITY", { note: "Situations by the name a get_stocks row gives them; a name that is no situation is refused with the names there are." }),
    f("since", "JUDGED", { note: "A New York date, YYYY-MM-DD, a date and time with its offset, or days back (7d); left out, the close before the last session." }),
    f("limit", "JUDGED", { note: "1 to 10, default 3." }),
  ],
  /** One list of companies (#771: no symbol beside symbols, no string-or-array union). */
  get_sec_filings: [
    f("symbols", "IDENTITY"),
    f("scope", "CHOSEN"),
    f("forms", "IDENTITY", { note: "EDGAR's own form names." }),
    f("items", "IDENTITY", { note: "8-K item codes." }),
    f("tier", "CHOSEN"),
    f("days", "JUDGED", { note: "1 to 365." }),
    f("include_amendments", "CHOSEN"),
    f("read", "IDENTITY", { note: "A filing's link or accession number." }),
    f("find", "TEXT", { note: "A phrase to find in each stock's newest filing of the form." }),
    f("part", "CHOSEN"),
  ],
  /** Any stock, ours or not: our stocks at a depth, a screen of the market, and named stocks in full. */
  get_stocks: [
    f("tickers", "IDENTITY", { note: "A list, never one value or a union (#771); at full up to FULL_LIMIT read whole, the rest named in the reply." }),
    f("ids", "IDENTITY"),
    f("status", "CHOSEN", { note: "The thesis statuses, any of them (T-31); left out, the stocks we hold and watch." }),
    f("analyst", "IDENTITY", { note: "By name or id; on an analyst's run, its own only." }),
    f("playbook", "IDENTITY", { note: "A playbook by its name or id, or none: a name that matches none is refused with the playbooks there are (ER-150, PR 2)." }),
    f("situation", "IDENTITY", { note: "Situations by the name a row gives them; a name that is no situation is refused with the names there are." }),
    f("note_ids", "IDENTITY"),
    f("detail", "CHOSEN", { note: "line, row or full (DEPTHS, lib/agent/row-for-model.ts); left out, row by name and line for a list or a screen." }),
    f("since", "JUDGED", { note: "A New York date, YYYY-MM-DD; the schema refuses any other shape." }),
    f("ours", "CHOSEN", { note: "The stocks we hold or watch kept (the default) or left out." }),
    f("filters", "JUDGED", { note: "{column, min, max} or {column, is}; a column not in the catalog, or a range on a yes/no column, is refused with the fix." }),
    f("trends", "CHOSEN"),
    f("sectors", "CHOSEN", { note: "The 11 GICS sectors." }),
    f("industry_groups", "IDENTITY", { note: "GICS industry group names, matched in any case and punctuation; one not on the list is refused with the list (readIndustries)." }),
    f("industries", "IDENTITY", { note: "GICS industry names, as industry_groups." }),
    f("reports_within_days", "JUDGED", { note: "0 to 100 calendar days." }),
    f("events_within_days", "JUDGED", { note: "1 to 365 calendar days: the FDA decisions dated in the companies' own 8-Ks." }),
    f("analyst_universe", "CHOSEN"),
    f("exclude", "IDENTITY", { note: "Tickers; a match it leaves out is named in the reply." }),
    f("sort_by", "IDENTITY", { note: "day, since or outlook on our stocks (STOCK_SORTS); on a screen a number column or market_cap; another is refused with the fix." }),
    f("sort", "CHOSEN"),
    f("limit", "JUDGED", { note: "1 to 50, a screen up to 25; the reply says how many matched." }),
  ],
  /** The builder's and the editor's proposal (suggest-config.ts), one schema per mode. */
  suggest_config: [
    f("playbook", "CHOSEN", { note: "The builder's only: its setups, confidence, slots and fence are filled in from the playbook (playbookFields)." }),
    f("name", "TEXT"),
    f("analystPrompt", "TEXT"),
    f("description", "TEXT"),
    f("setupIds", "CHOSEN"),
    f("sectors", "CHOSEN"),
    f("marketCapMin", "JUDGED", { note: "0, a negative or the $5T sentinel means no bound; the editor's null removes one (normalizeAnalystPatch)." }),
    f("marketCapMax", "JUDGED", { note: "As the floor." }),
    f("maxOpenPositions", "JUDGED", { note: "A whole number, 1 or more, saved as given; under 1 or not whole is refused (slotsProblem)." }),
    f("watchlist", "IDENTITY", { note: "Tickers cleaned and each once; Apply adds only what the analyst doesn't hold or watch (watchlistAdds)." }),
    f("exclusionList", "IDENTITY"),
    f("directionBias", "COMPUTED", { note: "A new analyst is long (NEW_ANALYST_DEFAULTS); the owner changes it in Settings." }),
    f("tradeSize", "COMPUTED", { principalOnly: true, note: "A new analyst's comes from NEW_ANALYST_DEFAULTS; the editor carries one only when the owner names an amount." }),
  ],
};

/** The tool factories, by registered name, and the modes' run-mode strings. */
export const WRITE_TOOL_EXPORTS: Record<string, string> = {
  place_trade: "placeTrade",
  sell: "sell",
  add: "add",
  record_thesis: "recordThesis",
  update_thesis: "updateThesis",
  write_note: "writeNoteTool",
  edit_triggers: "editTriggers",
  set_conviction: "setConviction",
  set_catalyst_date: "setCatalystDate",
  stop_watching: "stopWatching",
  watch_again: "watchAgain",
  pass_on_stock: "passOnStock",
  dispatch_thesis_research: "dispatchThesisResearch",
  suggest_change: "suggestChange",
};

export const MODE_PROMPTS: Array<{ mode: string; runMode: string; prompt: PromptName }> = [
  { mode: "research-run", runMode: "MORNING_PLAN", prompt: "daily" },
  { mode: "tactical", runMode: "INTRADAY_TACTICAL", prompt: "tactical" },
  { mode: "principal-chat", runMode: "PRINCIPAL_CHAT", prompt: "chat" },
];
