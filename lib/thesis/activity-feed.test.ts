/**
 * activity-feed.test.ts — one list, read the same way by
 * the Overview and the agent. From GEV's real rows, 2026-10-27 to 10-29
 * (Secular Compounder): three sale proposals, three trigger-run notes, four
 * fires and the expiry job's lines, as stored. Text cut to its opening.
 */
import { activityFeed, foldLooks, hasWrittenParagraph, notedItems, proposalSteps, serializeFeedItem, NOTED_ITEMS, type ProposalOrder, type StoredLine } from "./activity-feed";
import { activityRead } from "@/lib/agent/stock-context";
import { buildTimeline, isLook, reviewTitle, titleSegments, toRow, withPriceChanges, type TimelineUpdate } from "@/components/agent/sheets/thesis-timeline-utils";

const at = (iso: string) => new Date(iso);
const run = (id: string, mode = "INTRADAY_TACTICAL") => ({ runId: id, run: { mode } });
const TRAIL = "bd941c67-a53a-41b8-918f-d303ec3b5e66";
/** GEV's resolved list, the part the titles read: the account's 6% trail (the sale that fired) and the analyst's 15% review. */
const TRIGGERS = [
  { id: TRAIL, action: "EXIT", predicate: { watch: "move", is: "below", value: 6, variable: "peak" } },
  { id: "06506e39-522f-4ad1-aa62-d7fe10bf7003", action: "REVIEW", predicate: { watch: "move", is: "below", value: 15, variable: "peak" } },
];

const ORDERS: ProposalOrder[] = [
  // Tue 10-29 09:45:49 ET: proposed by the trigger run, still waiting.
  { id: "cmvtlj7h8000o07jtr5hif67i", status: "AWAITING_APPROVAL", intent: "CLOSE", side: "SELL", quantity: 9, symbol: "GEV", rationale: "GE Vernova is trading around $883 on Oct. 29 after third-quarter results beat expectations", rejectionMessage: null, expiresAt: at("2026-10-30T13:45:49.709Z"), alpacaConfirmedAt: null, filledPrice: null, createdAt: at("2026-10-29T13:45:49.709Z"), updatedAt: at("2026-10-29T13:45:49.709Z"), positionId: "pos-gev" },
  // Mon 10-28 09:40:58 ET: proposed, left to lapse a day later.
  { id: "cmvs5x4e5000s07lhq48zqebz", status: "EXPIRED", intent: "CLOSE", side: "SELL", quantity: 9, symbol: "GEV", rationale: "GE Vernova is at $848.12 on Oct. 28, still below both the $868 September base low", rejectionMessage: null, expiresAt: at("2026-10-29T13:40:58.850Z"), alpacaConfirmedAt: null, filledPrice: null, createdAt: at("2026-10-28T13:40:58.850Z"), updatedAt: at("2026-10-29T14:01:16.000Z"), positionId: "pos-gev" },
  { id: "cmvqqac8u000b08ijuvnpnrb3", status: "EXPIRED", intent: "CLOSE", side: "SELL", quantity: 9, symbol: "GEV", rationale: "GE Vernova is at $875.47 this morning, still well below the $987.31 line", rejectionMessage: null, expiresAt: at("2026-10-28T13:35:35.533Z"), alpacaConfirmedAt: null, filledPrice: null, createdAt: at("2026-10-27T13:35:35.533Z"), updatedAt: at("2026-10-28T14:00:58.000Z"), positionId: "pos-gev" },
];

const expiredCopy = (orderId: string) => ({ proposal: { from: { orderId, status: "AWAITING_APPROVAL" }, to: { orderId, status: "EXPIRED" } } });

const UPDATES: StoredLine[] = [
  // The expiry job's saved copies: the first two are covered by their orders' steps, the third names no order the feed holds.
  { id: "cmvtm32gx001807jtx0nhcii4", type: "PROPOSAL_EXPIRED", timestamp: at("2026-10-29T14:01:16.353Z"), summary: "CLOSE proposal on GEV expired without user decision", rationale: "The sale of 9 GEV expired without an answer.", fieldChanges: expiredCopy("cmvs5x4e5000s07lhq48zqebz") },
  { id: "cmvtlv8fv000z07jtgj1pt6hg", type: "TRIGGER_FIRED", timestamp: at("2026-10-29T13:55:10.843Z"), triggerId: "06506e39-522f-4ad1-aa62-d7fe10bf7003", priceAtTime: 889.055, summary: "Review if down 15% from the high since we bought", rationale: null },
  { id: "cmvtljbyt000u07jtwe1op938", type: "REVIEWED", timestamp: at("2026-10-29T13:45:55.541Z"), triggerId: TRAIL, priceAtTime: 881.14, summary: "Reviewed GEV thesis — no changes", rationale: "GE Vernova is around $883 on Oct. 29 after reporting a strong quarter", ...run("cmvtlisse000k07jtcm2d5e72") },
  { id: "cmvtlitlc000308l5t8msme4t", type: "TRIGGER_FIRED", timestamp: at("2026-10-29T13:45:31.728Z"), triggerId: TRAIL, priceAtTime: 882.71, summary: "Sell if down 6% from the high since we bought", rationale: null, ...run("cmvtlisse000k07jtcm2d5e72") },
  { id: "cmvsfpzci000208l10mo0s5jr", type: "TRIGGER_FIRED", timestamp: at("2026-10-28T18:15:21.906Z"), triggerId: "cf39ff35-5a15-43d4-a0f1-911cb5fd519b", priceAtTime: 884.8332, summary: "Review if below the 200-day average", rationale: "200-day $941.20; price $884.83 (−6.0% from it)" },
  { id: "cmvs6mu59000608l601o6wm90", type: "PROPOSAL_EXPIRED", timestamp: at("2026-10-28T14:00:58.653Z"), summary: "CLOSE proposal on GEV expired without user decision", rationale: "The sale of 9 GEV expired without an answer.", fieldChanges: expiredCopy("cmvqqac8u000b08ijuvnpnrb3") },
  { id: "cmvs5xab6000x07lhxdh577tr", type: "REVIEWED", timestamp: at("2026-10-28T13:41:06.546Z"), triggerId: "8861139d-9300-438c-9903-0aac1e68cc1b", priceAtTime: 841.26, summary: "Reviewed GEV thesis — no changes", rationale: "GE Vernova is at $848.12 on Oct. 28, so the stock is still below the $868 September base low", ...run("cmvs5wied000g07lhe4g9iz6j") },
  { id: "cmvs5wxyn000n07lhrwg6r637", type: "REVIEWED", timestamp: at("2026-10-28T13:40:50.543Z"), triggerId: "8861139d-9300-438c-9903-0aac1e68cc1b", priceAtTime: 843.48, summary: "Reviewed GEV thesis — no changes", rationale: "GE Vernova is at $848.12 this morning, so it is still below the $868 September base low", ...run("cmvs5wied000g07lhe4g9iz6j") },
  { id: "cmvs5wijs000i07lhhx29a9wv", type: "TRIGGER_FIRED", timestamp: at("2026-10-28T13:40:30.568Z"), triggerId: "8861139d-9300-438c-9903-0aac1e68cc1b", priceAtTime: 848.6, summary: "Sell if below $868", rationale: null, ...run("cmvs5wied000g07lhe4g9iz6j") },
  { id: "cmvs5wfod000008js5brxrt38", type: "TRIGGER_FIRED", timestamp: at("2026-10-28T13:40:26.845Z"), triggerId: "ae04d898-9865-42c5-885b-0107dac18a49", priceAtTime: 848.6, summary: "Review if below $850", rationale: null },
  { id: "cmvqr7261000608kxpqzjah67", type: "PROPOSAL_EXPIRED", timestamp: at("2026-10-27T14:01:02.137Z"), summary: "CLOSE proposal on GEV expired without user decision", rationale: "The sale of 9 GEV expired without an answer." },
  { id: "cmvqqakn4000l08ijrhqnv7tn", type: "REVIEWED", timestamp: at("2026-10-27T13:35:46.432Z"), triggerId: TRAIL, priceAtTime: 874.815, summary: "Reviewed GEV thesis — no changes", rationale: "GE Vernova is at $875.47 on Oct. 27, still below the $987.31 line", ...run("cmvqq9wvi000608ij5j1fvanr") },
  { id: "cmvqn1k41000z08l0urq42l27", type: "UPDATED", timestamp: at("2026-10-27T12:04:46.992Z"), priceAtTime: 855.12, summary: "Updated GEV thesis", rationale: "GE Vernova closed at $855.12 on Oct. 26, up 4.9% on the day", ...run("cmvqn0syi000y08l0jann683z", "MORNING_PLAN") },
];

const feed = activityFeed({ updates: UPDATES, orders: ORDERS });

describe("one list: the saved lines and each proposal's steps, newest first", () => {
  it("a proposal is its own steps, from the order; the expiry job's copies of them are dropped", () => {
    expect(feed.map((i) => i.id)).toEqual([
      "cmvtlv8fv000z07jtgj1pt6hg",
      "cmvtljbyt000u07jtwe1op938",
      "order:cmvtlj7h8000o07jtr5hif67i:proposed",
      "cmvtlitlc000308l5t8msme4t",
      "order:cmvs5x4e5000s07lhq48zqebz:expired",
      "cmvsfpzci000208l10mo0s5jr",
      "cmvs5xab6000x07lhxdh577tr",
      "order:cmvs5x4e5000s07lhq48zqebz:proposed",
      "cmvs5wxyn000n07lhrwg6r637",
      "cmvs5wijs000i07lhhx29a9wv",
      "cmvs5wfod000008js5brxrt38",
      "order:cmvqqac8u000b08ijuvnpnrb3:expired",
      "cmvqr7261000608kxpqzjah67",
      "cmvqqakn4000l08ijrhqnv7tn",
      "order:cmvqqac8u000b08ijuvnpnrb3:proposed",
      "cmvqn1k41000z08l0urq42l27",
    ]);
  });

  it("the paragraph lives on the Proposed step; Expired has a title and nothing else", () => {
    const [proposed, expired] = proposalSteps(ORDERS[1]);
    expect(proposed).toMatchObject({ type: "PROPOSAL_PROPOSED", rationale: "GE Vernova is at $848.12 on Oct. 28, still below both the $868 September base low" });
    expect(expired).toMatchObject({ type: "PROPOSAL_EXPIRED", rationale: null, timestamp: at("2026-10-29T13:40:58.850Z") });
    expect(proposalSteps(ORDERS[0]).map((s) => s.type)).toEqual(["PROPOSAL_PROPOSED"]);
  });

  it("a declined proposal's step carries your comment, never the proposal's reason again", () => {
    const [, declined] = proposalSteps({ ...ORDERS[1], status: "REJECTED", rejectionMessage: "Holding into the report." });
    expect(declined).toMatchObject({ type: "PROPOSAL_REJECTED", rationale: "Holding into the report." });
    const [, bare] = proposalSteps({ ...ORDERS[1], status: "REJECTED" });
    expect(bare.rationale).toBeNull();
  });
});

describe("the Overview's cut, and the agent's read of the same feed", () => {
  it("the Overview's Agent insights are the newest 5 with a written paragraph: notes and proposals, never a fire's figures", () => {
    const noted = notedItems(feed);
    expect(noted.length).toBeLessThanOrEqual(NOTED_ITEMS);
    expect(noted.every(hasWrittenParagraph)).toBe(true);
    expect(noted.map((i) => i.type)).not.toContain("TRIGGER_FIRED");
    // The 200-day fire carries the check's figures as its rationale; it is not a write-up.
    expect(hasWrittenParagraph(feed.find((i) => i.id === "cmvsfpzci000208l10mo0s5jr")!)).toBe(false);
    // Yesterday's two notes are write-ups and make the cut.
    expect(noted.map((i) => i.id)).toEqual(expect.arrayContaining(["cmvs5xab6000x07lhxdh577tr", "cmvs5wxyn000n07lhrwg6r637"]));
    // Newest first, like the feed.
    expect(noted.map((i) => i.timestamp.getTime())).toEqual([...noted].map((i) => i.timestamp.getTime()).sort((x, y) => y - x));
    // The owner's words on a proposal count as a paragraph.
    expect(hasWrittenParagraph({ type: "PROPOSAL_DECLINED", rationale: null, fieldChanges: { proposal: { to: { userMessage: "Not at this price." } } } })).toBe(true);
  });

  it("the agent reads the same feed as one list: the last 3 reviews, newest first; no fire, no proposal step", () => {
    const text = activityRead({ ticker: "GEV", feed })!;
    const lines = text.split("\n");
    expect(lines[0]).toBe("Activity on $GEV in the last 45 days, newest first: the last 3 reviews, 3 news notes and 3 of the owner's notes; and the owner's last answer on a trade, whatever its date. The owner's lines whole; of the rest, the newest 2 in full and the older by their first sentence.");
    expect(lines[1]).toBe("  Review by its analyst, Oct 29, 9:45 AM at $881.14: GE Vernova is around $883 on Oct. 29 after reporting a strong quarter [id cmvtljbyt000u07jtwe1op938]");
    expect(lines.slice(1, -1).every((l) => l.startsWith("  Review by "))).toBe(true);
    // In full, nothing is cut and the raw log is on the row: no pointer line.
    expect(lines.at(-1)).toMatch(/^  Review by /);
    expect(text).not.toContain("Trigger");
    expect(text).not.toContain("Proposed");
    expect(text).not.toContain("Expired");
    expect(text).not.toContain("expired without an answer");
  });

  it("an empty feed is no block", () => {
    expect(activityRead({ ticker: "X", feed: [] })).toBeNull();
  });
});

describe("one paragraph per trade: a run's note on a proposal and the proposal are one line", () => {
  it("GEV 10-29: the 9:45 note, stamped with the sale it wrote up, rides on the Proposed step; the note row is gone", () => {
    const stamped = UPDATES.map((u) => (u.id === "cmvtljbyt000u07jtwe1op938" ? { ...u, tradeId: "cmvtlj7h8000o07jtr5hif67i" } : u));
    const merged = activityFeed({ updates: stamped, orders: ORDERS });
    expect(merged).toHaveLength(feed.length - 1);
    expect(merged.some((i) => i.id === "cmvtljbyt000u07jtwe1op938")).toBe(false);
    const proposed = merged.find((i) => i.id === "order:cmvtlj7h8000o07jtr5hif67i:proposed")!;
    expect(proposed).toMatchObject({ type: "PROPOSAL_PROPOSED", runId: "cmvtlisse000k07jtcm2d5e72", runMode: "INTRADAY_TACTICAL", triggerId: TRAIL, priceAtTime: 881.14, rationale: "GE Vernova is around $883 on Oct. 29 after reporting a strong quarter" });
    const line = activityRead({ ticker: "GEV", feed: merged })!.split("\n")[1];
    // It answers as the note it carries.
    expect(line).toBe("  Review by its analyst, Oct 29, 9:45 AM at $881.14: GE Vernova is around $883 on Oct. 29 after reporting a strong quarter [id cmvtljbyt000u07jtwe1op938]");
  });
});

/**
 * The price on a Declined or Expired step, from the line its writer saved then.
 * PLTR (Secular Compounder): its sale of 38 shares, proposed 10-29 10:15 ET,
 * lapsed 10-30; the job flipped it at 10:30 ET, at $187.07. ASML: its sale of
 * 5 shares, declined 10-08 12:59 ET, at $1,782.07. Production stored neither
 * price (the writers record it now); free text is cut, and PLTR's note is
 * stamped with its sale, as notes are now.
 */
describe("a declined or expired proposal shows the price then", () => {
  const PLTR = "cmvtmlg0p000708l5i68zo9w0";
  const ASML = "cmuyg481u000i04l7atzmlo64";
  const SELL = "21976408-e091-49d6-9411-649feba59fdf";
  const pltr: ProposalOrder = { id: PLTR, status: "EXPIRED", intent: "CLOSE", side: "SELL", quantity: 38, symbol: "PLTR", rationale: "(the reason)", rejectionMessage: null, expiresAt: at("2026-10-30T14:15:33.698Z"), alpacaConfirmedAt: null, filledPrice: null, createdAt: at("2026-10-29T14:15:33.698Z"), updatedAt: at("2026-10-30T14:30:50.982Z"), positionId: "cmur09ux8000004kwtc96y54i" };
  const asml: ProposalOrder = { id: ASML, status: "REJECTED", intent: "CLOSE", side: "SELL", quantity: 5, symbol: "ASML", rationale: "(the reason)", rejectionMessage: "(your comment)", expiresAt: at("2026-10-08T18:33:20.725Z"), alpacaConfirmedAt: at("2026-10-08T16:59:50.488Z"), filledPrice: null, createdAt: at("2026-10-07T18:33:20.725Z"), updatedAt: at("2026-10-08T16:59:50.559Z"), positionId: "cmtn0hpa6000304juujs868k7" };
  const copy = (orderId: string, status: string) => ({ proposal: { from: { orderId, status: "AWAITING_APPROVAL" }, to: { orderId, status } } });
  const lapse: StoredLine = { id: "cmvv2kygv000z08l2l6gy5txh", type: "PROPOSAL_EXPIRED", timestamp: at("2026-10-30T14:30:51.007Z"), summary: "CLOSE proposal on PLTR expired without user decision", priceAtTime: 187.07, fieldChanges: copy(PLTR, "EXPIRED") };
  const decline: StoredLine = { id: "cmuzs7twn000106js6z0075a2", type: "PROPOSAL_REJECTED", timestamp: at("2026-10-08T16:59:50.951Z"), summary: "Rejected CLOSE proposal on ASML", priceAtTime: 1782.07, fieldChanges: copy(ASML, "REJECTED") };
  const pltrDay: StoredLine[] = [
    { id: "cmvtmlt2r000908l5839rw9tl", type: "REVIEWED", timestamp: at("2026-10-29T14:15:50.643Z"), triggerId: SELL, priceAtTime: 195.22, summary: "Reviewed PLTR thesis — no changes", rationale: "(the analyst's note)", tradeId: PLTR, ...run("cmvtmleo5000408l5qmvb66bz") },
    { id: "cmvtmlfkm000608l58n4y11pm", type: "TRIGGER_FIRED", timestamp: at("2026-10-29T14:15:33.142Z"), triggerId: SELL, priceAtTime: 195.39, summary: "Sell if below $196", ...run("cmvtmleo5000408l5qmvb66bz") },
  ];
  const step = (feed: ReturnType<typeof activityFeed>, type: string) => feed.find((i) => i.type === type && i.id.startsWith("order:"))!;

  it("PLTR: the expiry line's price lands on the Expired step; the saved line is still dropped; the note stays on Proposed", () => {
    const feed = activityFeed({ updates: [lapse, ...pltrDay], orders: [pltr] });
    expect(feed.map((i) => [i.id, i.priceAtTime])).toEqual([
      [`order:${PLTR}:expired`, 187.07],
      [`order:${PLTR}:proposed`, 195.22],
      ["cmvtmlfkm000608l58n4y11pm", 195.39],
    ]);
    expect(step(feed, "PROPOSAL_PROPOSED")).toMatchObject({ rationale: "(the analyst's note)", runId: "cmvtmleo5000408l5qmvb66bz", triggerId: SELL });
    expect(step(feed, "PROPOSAL_EXPIRED").rationale).toBeNull();
  });

  it("ASML: the decline line's price lands on the Declined step, with your comment", () => {
    expect(step(activityFeed({ updates: [decline], orders: [asml] }), "PROPOSAL_REJECTED")).toMatchObject({ priceAtTime: 1782.07, rationale: "(your comment)" });
  });

  it("no saved line, or one saved without a price (every row before this change): no price", () => {
    expect(step(activityFeed({ updates: [], orders: [pltr] }), "PROPOSAL_EXPIRED").priceAtTime).toBeNull();
    expect(step(activityFeed({ updates: [{ ...lapse, priceAtTime: null }], orders: [pltr] }), "PROPOSAL_EXPIRED").priceAtTime).toBeNull();
    // An expiry copy never prices a Declined step.
    expect(step(activityFeed({ updates: [{ ...lapse, fieldChanges: copy(ASML, "EXPIRED") }], orders: [asml] }), "PROPOSAL_REJECTED").priceAtTime).toBeNull();
  });

  it("the agent reads the price on a decline it is sent; a lapse with no words is not sent", () => {
    expect(activityRead({ ticker: "PLTR", feed: activityFeed({ updates: [lapse, ...pltrDay], orders: [pltr] }) }) ?? "").not.toContain("Expired");
    expect(activityRead({ ticker: "ASML", feed: activityFeed({ updates: [decline], orders: [asml] }) })!.split("\n")[1]).toBe("  Declined sell 5 shares by the owner, Oct 8, 12:59 PM at $1782.07: (your comment)");
  });

  it("the timeline draws the move from the previous priced row: $195.22 → $187.07", () => {
    const rows = withPriceChanges(activityFeed({ updates: [lapse, ...pltrDay], orders: [pltr] }).map((i) => toRow({ kind: "event", row: serializeFeedItem(i) as unknown as TimelineUpdate })));
    expect(rows[0]).toMatchObject({ type: "PROPOSAL_EXPIRED", price: 187.07 });
    expect(rows[0].priceChange?.dollars).toBeCloseTo(-8.15, 2);
    expect(rows[0].priceChange?.pct).toBeCloseTo(-4.17, 2);
  });
});

describe("a review's verdict and the line it answers: one title on the page, the same line for the agent", () => {
  // GEV 10-29 09:45's review, given a verdict and the 10-28 09:41 review it answers.
  const ANSWERED = "cmvs5xab6000x07lhxdh577tr";
  const withVerdict = UPDATES.map((u) =>
    u.id === "cmvtljbyt000u07jtwe1op938" ? { ...u, verdict: "WEAKER", answersUpdateId: ANSWERED, answers: { timestamp: at("2026-10-28T13:41:06.546Z") } } : u,
  );
  const verdictFeed = activityFeed({ updates: withVerdict, orders: ORDERS });

  it("the agent's line: who, when, the price, the verdict's word, the note and its own id", () => {
    expect(activityRead({ ticker: "GEV", feed: verdictFeed })!.split("\n")[1]).toBe(
      "  Review by its analyst, Oct 29, 9:45 AM at $881.14: weaker. GE Vernova is around $883 on Oct. 29 after reporting a strong quarter [id cmvtljbyt000u07jtwe1op938]",
    );
  });

  it("the page says the same in words people read: Reviewed · Sell if down 6% from the high since we bought, and Thesis weaker under it", () => {
    const item = verdictFeed.find((i) => i.id === "cmvtljbyt000u07jtwe1op938")!;
    const row = serializeFeedItem(item) as unknown as TimelineUpdate;
    expect(isLook(row)).toBe(true);
    // A run whose analyst the loader didn't name reads "its analyst" (lib/thesis/writers.ts).
    expect(reviewTitle(row, TRIGGERS)).toEqual({ primary: "Reviewed", secondary: "by its analyst · Sell if down 6% from the high since we bought" });
    expect(reviewTitle(row)).toEqual({ primary: "Reviewed", secondary: "by its analyst" });
    // The verdict is the first thing on the line under the title, a review's or a proposal's alike.
    expect(toRow({ kind: "event", row }).moved?.split(" · ")[0]).toBe("Thesis weaker");
    const proposal = { ...row, type: "PROPOSAL_PROPOSED", fieldChanges: { proposal: { from: null, to: { intent: "CLOSE", quantity: 9, status: "AWAITING_APPROVAL" } } } };
    expect(titleSegments(proposal)).toMatchObject({ primary: "Proposal:", trade: { action: "SELL", state: "proposed" } });
    expect(titleSegments(proposal).secondary).toMatch(/^Sell 9 shares/);
    expect(toRow({ kind: "event", row: proposal }).moved?.split(" · ")[0]).toBe("Thesis weaker");
  });

  it("a note stamped with the proposal it wrote up gives the Proposed step its verdict", () => {
    const stamped = withVerdict.map((u) => (u.id === "cmvtljbyt000u07jtwe1op938" ? { ...u, tradeId: "cmvtlj7h8000o07jtr5hif67i" } : u));
    const proposed = activityFeed({ updates: stamped, orders: ORDERS }).find((i) => i.id === "order:cmvtlj7h8000o07jtr5hif67i:proposed")!;
    expect(proposed).toMatchObject({ verdict: "WEAKER", answersUpdateId: ANSWERED, noteId: "cmvtljbyt000u07jtwe1op938" });
  });
});

describe("the rule kept on a line (2026-11-03)", () => {
  it("rides from the stored line to the feed item and the serialized page row; a proposal step has none", () => {
    const line: StoredLine = { id: "u-kept", timestamp: at("2026-11-03T13:01:00Z"), type: "REVIEWED", summary: "Reviewed GEV thesis — no changes", rationale: "note", ...run("r-kept", "MORNING_PLAN"), triggerId: TRAIL, triggerAction: "EXIT", triggerCondition: TRIGGERS[0].predicate, verdict: "UNCHANGED" };
    const feed = activityFeed({ updates: [line], orders: [ORDERS[0]] });
    const kept = feed.find((i) => i.id === "u-kept")!;
    expect([kept.triggerAction, kept.triggerCondition]).toEqual(["EXIT", TRIGGERS[0].predicate]);
    expect(serializeFeedItem(kept)).toMatchObject({ triggerAction: "EXIT", triggerCondition: TRIGGERS[0].predicate });
    const step = feed.find((i) => i.type === "PROPOSAL_PROPOSED")!;
    expect([step.triggerAction, step.triggerCondition]).toEqual([null, null]);
  });
});

describe("a trigger's proposal the close pass took down (before Dec 5, 2026), as its Activity still reads", () => {
  // PLTR 10-23, as the 30-day replay leaves it: the Auto-sell at $196, withdrawn on the $196.75 close.
  const card: ProposalOrder = { id: "card-pltr", status: "WITHDRAWN", intent: "CLOSE", side: "SELL", quantity: 38, symbol: "PLTR", rationale: null, rejectionMessage: null, expiresAt: null, triggerIds: ["trail-pltr"], withdrawnReason: "closed back above $196 at $196.75", alpacaConfirmedAt: null, filledPrice: null, createdAt: at("2026-10-23T18:40:20Z"), updatedAt: at("2026-10-23T20:20:05Z"), positionId: "pos-pltr" };

  it("is its own step, titled with why, at the close: the owner sees it and so does the next run", () => {
    const [withdrawn, proposed] = activityFeed({ updates: [], orders: [card] });
    expect([withdrawn.type, withdrawn.summary, withdrawn.timestamp, withdrawn.rationale]).toEqual(["PROPOSAL_WITHDRAWN", "Withdrawn: closed back above $196 at $196.75", at("2026-10-23T20:20:05Z"), null]);
    expect(proposed.type).toBe("PROPOSAL_PROPOSED");
    expect(titleSegments(withdrawn as unknown as TimelineUpdate)).toEqual({ primary: "Proposal:", secondary: "Withdrawn — Sell 38 shares", trade: { action: "SELL", state: "ended" } });
    // A withdrawal carries no words, so the agent's list leaves it out; the withdrawn card is off the row's `proposal_waiting`.
    expect(activityRead({ ticker: "PLTR", feed: [withdrawn, proposed] })).toBeNull();
  });
});

describe("a card its analyst withdrew: the review that took it down is the Withdrawn line", () => {
  // NVDA (Secular Compounder): a sale proposed Nov 13 and still waiting on Dec 2; a later run withdraws it and says why.
  const card: ProposalOrder = { id: "card-nvda", status: "WITHDRAWN", intent: "CLOSE", side: "SELL", quantity: 33, symbol: "NVDA", rationale: "Nvidia is down again today around $162, and I proposed selling your shares.", rejectionMessage: null, expiresAt: null, triggerIds: [], proposedAt: at("2026-11-13T14:50:00Z"), withdrawnReason: "its analyst withdrew it", alpacaConfirmedAt: null, filledPrice: null, createdAt: at("2026-11-13T14:50:00Z"), updatedAt: at("2026-12-04T15:06:10Z"), positionId: "pos-nvda" };
  const opening: StoredLine = { id: "note-open", type: "REVIEWED", timestamp: at("2026-11-13T14:50:20Z"), priceAtTime: 162.26, verdict: "BROKEN", summary: "Reviewed NVDA thesis", rationale: "Nvidia is down again today around $162, and I proposed selling your shares.", tradeId: "card-nvda", runId: "run-open", run: { mode: "INTRADAY_TACTICAL", startedAt: at("2026-11-13T14:48:00Z") } };
  const why: StoredLine = { id: "note-why", type: "REVIEWED", timestamp: at("2026-12-04T15:05:40Z"), priceAtTime: 171.4, verdict: "STRONGER", summary: "Reviewed NVDA thesis", rationale: "The reinstated CEO and the beat change the case; I no longer want the 33 shares sold.", runId: "run-why", run: { mode: "MORNING_PLAN", startedAt: at("2026-12-04T15:00:00Z") } };

  it("the stamped note rides on the Withdrawn step at its own time; the opening note stays on Proposed", () => {
    const feed = activityFeed({ updates: [{ ...why, tradeId: "card-nvda" }, opening], orders: [card] });
    expect(feed.map((i) => i.id)).toEqual(["order:card-nvda:withdrawn", "order:card-nvda:proposed"]);
    const [withdrawn, proposed] = feed;
    expect(withdrawn).toMatchObject({ timestamp: why.timestamp, rationale: why.rationale, runId: "run-why", verdict: "STRONGER", priceAtTime: 171.4, noteId: "note-why" });
    expect(proposed).toMatchObject({ rationale: opening.rationale, runId: "run-open", noteId: "note-open" });
    expect(titleSegments(withdrawn as unknown as TimelineUpdate)).toEqual({ primary: "Proposal:", secondary: "Withdrawn — Sell 33 shares for $5,656.20", trade: { action: "SELL", state: "ended" } });
    expect(toRow({ kind: "event", row: withdrawn as unknown as TimelineUpdate }).moved?.split(" · ")[0]).toBe("Thesis stronger");
  });

  it("the agent's read is the same before and after the stamp: the same review, time, price and id", () => {
    const before = activityRead({ ticker: "NVDA", feed: activityFeed({ updates: [why, opening], orders: [card] }) });
    const after = activityRead({ ticker: "NVDA", feed: activityFeed({ updates: [{ ...why, tradeId: "card-nvda" }, opening], orders: [card] }) });
    expect(after).toBe(before);
    expect(after).toContain("Review by its analyst, Dec 4, 10:05 AM at $171.40: stronger. The reinstated CEO");
  });

  it("a note from the run that proposed the card stays on Proposed, even once the card is withdrawn; a line with no run start reads as before", () => {
    const feed = activityFeed({ updates: [opening], orders: [card] });
    expect(feed.find((i) => i.type === "PROPOSAL_PROPOSED")?.noteId).toBe("note-open");
    expect(feed.find((i) => i.type === "PROPOSAL_WITHDRAWN")?.rationale).toBeNull();
    const noStart = activityFeed({ updates: [{ ...why, tradeId: "card-nvda", run: { mode: "MORNING_PLAN" } }], orders: [card] });
    expect(noStart.find((i) => i.type === "PROPOSAL_PROPOSED")?.noteId).toBe("note-why");
  });
});

describe("one item per review on the screen (CRWD, Dec 3)", () => {
  // CRWD's rows as stored, 2026-12-03 (ET): a run fired on "Review if up 8% from yesterday's close", wrote three
  // trigger edits with no note, and ended its review; a second run fired on the buy line the first wrote and proposed
  // the buy; a Flag for Review fire started no run.
  const R8 = { watch: "move", is: "above", value: 8, variable: "prev_close" };
  const ops = (texts: string[]) => ({ noNote: { from: null, to: true }, triggerOps: { from: null, to: texts.map((text) => ({ op: "add", text })) } });
  const LINES: StoredLine[] = [
    { id: "note-buy", timestamp: at("2026-12-04T00:35:34Z"), type: "UPDATED", rationale: "Cleared the 20-day high on volume.", ...run("run-buy"), triggerId: "t-buy", triggerAction: "ENTER", triggerCondition: { watch: "price", is: "above", variable: "high20" }, verdict: "STRONGER", tradeId: "o-buy", fieldChanges: { outlook: { from: "NEUTRAL", to: "BULLISH" }, outlookReason: { from: "a", to: "b" } } },
    { id: "fire-buy", timestamp: at("2026-12-04T00:35:08Z"), type: "TRIGGER_FIRED", summary: "Buy if above the 20-day high", rationale: "20-day high $480.10; price $482.00", ...run("run-buy"), triggerId: "t-buy", triggerAction: "ENTER" },
    { id: "note-8", timestamp: at("2026-12-04T00:31:03Z"), type: "UPDATED", rationale: "The move is the report, not the tape.", ...run("run-8"), triggerId: "t-8", triggerAction: "REVIEW", triggerCondition: R8, verdict: "STRONGER", fieldChanges: { outlookReason: { from: "a", to: "b" } } },
    { id: "edit-3", timestamp: at("2026-12-04T00:30:49Z"), type: "UPDATED", ...run("run-8"), fieldChanges: ops(["Added: Buy if above the 20-day high", "Added: Stop watching if below $380"]) },
    { id: "edit-2", timestamp: at("2026-12-04T00:30:47Z"), type: "UPDATED", ...run("run-8"), fieldChanges: ops(["Review cadence 30 days → 7 days"]) },
    { id: "edit-1", timestamp: at("2026-12-04T00:30:43Z"), type: "UPDATED", ...run("run-8"), fieldChanges: ops(["Removed: Review if earnings beat 5% or more"]) },
    { id: "fire-8", timestamp: at("2026-12-04T00:30:25Z"), type: "TRIGGER_FIRED", summary: "Review if up 8% from yesterday's close", ...run("run-8"), triggerId: "t-8", triggerAction: "REVIEW", triggerCondition: R8 },
    { id: "fire-flag", timestamp: at("2026-12-02T15:00:00Z"), type: "TRIGGER_FIRED", summary: "Review if below the 50-day average", triggerId: "t-50" },
    // Nov 27: the inherited "Review if within 5 days before earnings" fired at 9:30 with Flag for Review (no run); the 10:00 morning review answered it.
    { id: "note-earn", timestamp: at("2026-11-27T15:02:26Z"), type: "UPDATED", rationale: "Into the print with the plan unchanged.", ...run("run-morning", "MORNING_PLAN"), triggerId: "t-earn", triggerAction: "REVIEW", triggerCondition: { watch: "report", is: "before", value: 5 }, verdict: "UNCHANGED" },
    { id: "fire-earn", timestamp: at("2026-11-27T14:30:40Z"), type: "TRIGGER_FIRED", summary: "Review if within 5 days before earnings", triggerId: "t-earn" },
    // Nov 20: the same rule fired and no review followed before it fired again.
    { id: "fire-earn-old", timestamp: at("2026-11-20T14:30:00Z"), type: "TRIGGER_FIRED", summary: "Review if within 5 days before earnings", triggerId: "t-earn" },
  ];
  const BUY: ProposalOrder = { id: "o-buy", status: "AWAITING_APPROVAL", intent: "OPEN", side: "BUY", quantity: 14, symbol: "CRWD", rationale: null, rejectionMessage: null, expiresAt: at("2026-12-05T21:00:00Z"), alpacaConfirmedAt: null, filledPrice: null, createdAt: at("2026-12-04T00:35:30Z"), updatedAt: at("2026-12-04T00:35:30Z"), positionId: null, proposedAt: at("2026-12-04T00:35:30Z") };
  const feed = activityFeed({ updates: LINES, orders: [BUY] });
  const screen = foldLooks(feed);

  it("each review carries its run's fire and trigger edits, and a flagged fire the review that answered it; a fire no review followed keeps its own line", () => {
    expect(screen.map((i) => [i.id, (i.folded ?? []).map((f) => f.id)])).toEqual([
      ["order:o-buy:proposed", ["fire-buy"]],
      ["note-8", ["edit-3", "edit-2", "edit-1", "fire-8"]],
      ["fire-flag", []],
      ["note-earn", ["fire-earn"]],
      ["fire-earn-old", []],
    ]);
  });

  it("reads as the owner's design: the title, then what moved", () => {
    const rows = screen.map((i) => serializeFeedItem(i) as unknown as TimelineUpdate);
    const [proposal, look] = rows.map((u) => toRow({ kind: "event", row: u }));
    expect(proposal.title).toEqual({ primary: "Proposal:", secondary: "Buy 14 shares", trade: { action: "BUY", state: "proposed", kind: "Proposal" } });
    expect(proposal.moved).toBe("Thesis stronger · Outlook now Bullish · Opinion updated");
    expect(reviewTitle(rows[1])).toEqual({ primary: "Reviewed", secondary: "by its analyst · Up 8% from yesterday's close" });
    // The loader names the run's analyst, and the title says it.
    expect(reviewTitle({ ...rows[1], runAnalyst: "Tech Leaders" })).toEqual({ primary: "Reviewed", secondary: "by Tech Leaders · Up 8% from yesterday's close" });
    expect(look.moved).toBe("Thesis stronger · Opinion updated · 4 triggers changed");
    expect(look.chips).toHaveLength(4);
    // Opened, the proposal says what fired it, with the check's figures.
    expect(proposal.fired).toEqual(["20-day high $480.10; price $482.00"]);
    expect(look.fired).toEqual([]);
  });

  it("the Triggers filter keeps every review a fire folded into, the proposal as much as the review", () => {
    const rows = screen.map((i) => serializeFeedItem(i) as unknown as TimelineUpdate);
    expect(buildTimeline(rows, "triggers").map((t) => (t.kind === "event" ? t.row.id : ""))).toEqual(["order:o-buy:proposed", "note-8", "fire-flag", "note-earn", "fire-earn-old"]);
  });

  it("folding leaves the feed the agents read as it was", () => {
    const fresh = activityFeed({ updates: LINES, orders: [BUY] });
    expect(feed.map((i) => i.id)).toEqual(fresh.map((i) => i.id));
    expect(feed.some((i) => "folded" in i)).toBe(false);
    expect(activityRead({ ticker: "CRWD", feed })).toBe(activityRead({ ticker: "CRWD", feed: fresh }));
  });

  it("the Thesis tab's newest noted lines are the reviews, each with what it carries", () => {
    expect(notedItems(screen).map((i) => [i.id, i.folded?.length ?? 0])).toEqual([
      ["order:o-buy:proposed", 1],
      ["note-8", 4],
      ["note-earn", 1],
    ]);
  });
});

describe("one line per trade on the screen (CSCO's buy, Dec 3; IOT's sale, Dec 4)", () => {
  // The rows as stored. The fill writes the change of status a few milliseconds after the fill's own time.
  const CSCO_POSITION = "cmx7nprjn000c07k1x65vxslk";
  const swapped = [
    { op: "remove", text: "Removed: Review if below $95.93 · only on the close" },
    { op: "remove", text: "Removed: Review every 7 days" },
    { op: "remove", text: "Removed: Stop watching if below $94.61 · only on the close" },
    { op: "remove", text: "Removed: Buy if above $105.42 and above 1.5× normal volume" },
    { op: "add", text: "Stop set: $94.61" },
    { op: "edit", text: "Changed: Sell if below $94.61 → Sell if below $101.99" },
  ];
  const filled = (o: Partial<ProposalOrder> & Pick<ProposalOrder, "id" | "intent" | "side" | "quantity" | "symbol" | "positionId">): ProposalOrder => ({
    status: "FILLED", rationale: null, rejectionMessage: null, expiresAt: null, alpacaConfirmedAt: null, filledPrice: null, createdAt: at("2026-12-01T00:00:00Z"), updatedAt: at("2026-12-01T00:00:00Z"), ...o,
  });
  const BUY = filled({ id: "cmx7nprjr000d07k1q7edoa66", intent: "OPEN", side: "BUY", quantity: 35, symbol: "CSCO", positionId: CSCO_POSITION, filledPrice: 108.49, proposedPrice: 106.15, proposedAt: at("2026-12-03T14:35:23.728Z"), createdAt: at("2026-12-03T14:35:23.695Z"), alpacaConfirmedAt: at("2026-12-03T20:40:56.536Z"), filledAt: at("2026-12-03T20:40:56.551Z"), updatedAt: at("2026-12-03T20:45:03.305Z") });
  const OPENED: StoredLine = { id: "cmx7q2274000107l1tehvuj1g", type: "STATUS_CHANGED", timestamp: at("2026-12-03T20:40:56.608Z"), tradeId: CSCO_POSITION, summary: "Promoted CSCO LONG WATCHING → HOLDING on approved proposal", fieldChanges: { status: { from: "WATCHING", to: "HOLDING" }, triggerOps: { from: null, to: swapped } } };
  // A buy from before the orders were kept (June): its line is the only one that says it.
  const OLD: StoredLine = { id: "old-opened", type: "STATUS_CHANGED", timestamp: at("2026-06-18T14:00:00Z"), tradeId: "pos-june", summary: "Promoted CSCO LONG ACTIVE → HOLDING", fieldChanges: { status: { from: "WATCHING", to: "HOLDING" } } };
  const row = (i: ReturnType<typeof foldLooks>[number]) => toRow({ kind: "event", row: serializeFeedItem(i) as unknown as TimelineUpdate });

  it("a buy is one line: the position opened goes inside the buy's fill, with the triggers it swapped", () => {
    const screen = foldLooks(activityFeed({ updates: [OPENED, OLD], orders: [BUY] }));
    expect(screen.map((i) => [i.id, (i.folded ?? []).map((f) => f.id)])).toEqual([
      ["order:cmx7nprjr000d07k1q7edoa66:approved", ["cmx7q2274000107l1tehvuj1g"]],
      ["order:cmx7nprjr000d07k1q7edoa66:proposed", []],
      ["old-opened", []],
    ]);
    const buy = row(screen[0]);
    expect(buy.title).toEqual({ primary: "Trade:", secondary: "Bought 35 shares, $3,797.15 cost", trade: { action: "BUY", state: "filled" } });
    expect(buy.moved).toBe("6 triggers changed");
    expect(buy.chips).toHaveLength(6);
    // Alone, it says the event, never the raw status words.
    expect(row(screen[2]).title).toEqual({ primary: "Position opened", secondary: null });
  });

  it("a sale is one line: the position closed goes inside the sale's fill written with it", () => {
    const IOT = "cmv9m90g0000a06l3zv45o24s";
    const SALE = filled({ id: "cmx92zndo000t07ifc4g8sw5w", intent: "CLOSE", side: "SELL", quantity: 300, symbol: "IOT", positionId: IOT, filledPrice: 42.240167, proposedPrice: 41.02, proposedAt: at("2026-12-04T14:30:45.239Z"), createdAt: at("2026-12-04T14:30:45.239Z"), alpacaConfirmedAt: at("2026-12-04T19:34:41.811Z"), filledAt: at("2026-12-04T19:34:41.801Z"), updatedAt: at("2026-12-04T19:35:01.736Z") });
    const CLOSED: StoredLine = { id: "cmx934pxi000108l55hgndh3l", type: "CLOSED", timestamp: at("2026-12-04T19:34:41.862Z"), summary: "Closed IOT position on approved proposal — MANUAL", rationale: "Samsara beat and raised, but the stock is down this morning", fieldChanges: { status: { from: "HOLDING", to: "RETIRED" }, retiredReason: { from: null, to: "SOLD" } } };
    // The next morning the analyst put it back on watch: a change of its own.
    const BACK: StoredLine = { id: "back", type: "STATUS_CHANGED", timestamp: at("2026-12-04T20:01:16Z"), summary: "Updated IOT: RETIRED → WATCHING", fieldChanges: { status: { from: "RETIRED", to: "WATCHING" } } };
    const screen = foldLooks(activityFeed({ updates: [BACK, CLOSED], orders: [SALE] }));
    expect(screen.map((i) => [i.id, (i.folded ?? []).map((f) => f.id)])).toEqual([
      ["back", []],
      ["order:cmx92zndo000t07ifc4g8sw5w:approved", ["cmx934pxi000108l55hgndh3l"]],
      ["order:cmx92zndo000t07ifc4g8sw5w:proposed", []],
    ]);
    expect(row(screen[1]).title.secondary).toBe("Sold 300 shares for $12,672.05");
    expect(row(screen[1]).moved).toBeNull();
    // A sale more than ten minutes from the line is another trade: the line says itself.
    const later = { ...SALE, alpacaConfirmedAt: at("2026-12-04T19:50:00Z") };
    expect(foldLooks(activityFeed({ updates: [CLOSED], orders: [later] })).find((i) => i.id === CLOSED.id)).toBeDefined();
  });

  it("a sale that kept the stock on watch (CORT, 10-20) says so on the sale's line", () => {
    const SALE = filled({ id: "o-cort", intent: "CLOSE", side: "SELL", quantity: 43, symbol: "CORT", positionId: "pos-cort", filledPrice: 112.580465, expiresAt: at("2026-10-20T22:02:23.037Z"), createdAt: at("2026-10-20T13:02:23.037Z"), alpacaConfirmedAt: at("2026-10-20T13:45:44.900Z") });
    const CLOSED: StoredLine = { id: "cort-closed", type: "CLOSED", timestamp: at("2026-10-20T13:45:45.063Z"), summary: "Closed CORT on approved proposal — MANUAL; belief intact, kept on watch", rationale: "Selling Corcept at ~$112.", fieldChanges: { status: { from: "HOLDING", to: "WATCHING" }, beliefSurvived: { from: null, to: true } } };
    const [sale] = foldLooks(activityFeed({ updates: [CLOSED], orders: [SALE] })).filter((i) => i.id === "order:o-cort:approved");
    expect(sale.folded?.map((f) => f.id)).toEqual(["cort-closed"]);
    expect(row(sale).moved).toBe("Back to watching");
  });

  it("the agents' read keeps every line", () => {
    const feed = activityFeed({ updates: [OPENED, OLD], orders: [BUY] });
    foldLooks(feed);
    expect(feed.map((i) => i.id)).toContain(OPENED.id);
    expect(activityRead({ ticker: "CSCO", feed })).toBe(activityRead({ ticker: "CSCO", feed: activityFeed({ updates: [OPENED, OLD], orders: [BUY] }) }));
  });
});
