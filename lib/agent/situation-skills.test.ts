/**
 * The skills (lib/agent/engine/skills/*.md): one short file per situation,
 * sent as written. Each says what to find out, what can follow and what done
 * looks like; code picks the part for a stock we hold or one we watch and
 * writes none of the words.
 */
import { readdirSync } from "fs";
import { MODES } from "@/lib/agent/modes";
import { ROW_FIELDS } from "@/lib/agent/row-for-model";
import { SITUATIONS, type SituationCode } from "./situations";
import { guidanceFor, situationText, skillIndex, skillSource, SKILLS_DIR } from "./situation-skills";
import { instructionText } from "@/lib/agent/engine/instructions";

const SKILLS = Object.keys(SITUATIONS) as SituationCode[];
const file = (c: SituationCode) => skillSource(SITUATIONS[c].skill);

describe("eleven skills, one file each", () => {
  it("every situation has a skill, and every file in the folder is one of them", () => {
    expect(SKILLS).toEqual(["PROMOTED_AWAITING", "SALE_FIRED", "BUY_FIRED", "ADD_FIRED", "REPORT_AHEAD", "REPORT", "FILING", "NEWS", "PROTECTION", "REVIEW_DUE", "SOLD_ONE_REVIEW"]);
    expect(readdirSync(SKILLS_DIR).sort()).toEqual(SKILLS.map((c) => SITUATIONS[c].skill).sort());
    expect(skillIndex().map((x) => x.id)).toEqual(SKILLS);
  });
  // 2026-12-09: 1,500 to 1,650: a watch's question, what setup it is forming and which playbook fits it, in full sentences (#1393).
  it("none is over 1,650 characters", () => {
    for (const c of SKILLS) expect([c, file(c).length <= 1_650]).toEqual([c, true]);
  });
  it("each asks numbered questions and says what done looks like", () => {
    for (const c of SKILLS) {
      expect([c, /^1\. .+\?/m.test(file(c))]).toEqual([c, true]);
      expect([c, file(c).includes("Done: one note")]).toEqual([c, true]);
    }
  });
  it("none names a tool, a field of the row, a code, or anything for code to fill in", () => {
    // Two tools are named by an everyday verb, sell and add; a skill uses the verbs.
    const tools = new Set(Object.values(MODES).flatMap((m) => [...(m.toolAllowlist ?? [])] as string[]).filter((t) => t !== "sell" && t !== "add"));
    const fields = Object.keys(ROW_FIELDS).filter((k) => k.includes("_") || /[a-z][A-Z]/.test(k));
    // The scan reads every tool's name. 2026-12-11: 30 to 25, ER-150 PR 1: get_stocks is one tool where five were; what a skill may not name is unchanged.
    expect(tools.size).toBeGreaterThan(25);
    for (const c of SKILLS) {
      const words = new Set(file(c).split(/[^A-Za-z_]+/));
      expect([c, [...tools, ...fields].filter((t) => words.has(t))]).toEqual([c, []]);
      expect([c, file(c).match(/[`{}$]\{?|\b[A-Z]{2,}_[A-Z_]+\b|\[id/g)?.filter((m) => m !== "$") ?? []]).toEqual([c, []]);
    }
  });
  it("none carries the two sentences that are refusals now: a sale that already waits, and a full analyst", () => {
    for (const c of SKILLS) expect([c, file(c).match(/already waits|proposal waiting|analyst is full|free slot|every slot/gi)]).toEqual([c, null]);
  });
});

describe("the part that fits the stock", () => {
  const HOLD = "A stock we hold.";
  const WATCH = "A stock we watch.";
  it("a holding gets the file without the watch's paragraph, a watch without the holding's; a person gets the whole file", () => {
    for (const c of ["REPORT_AHEAD", "REPORT", "FILING", "NEWS", "REVIEW_DUE"] as const) {
      const whole = situationText(c, null);
      expect(whole).toBe(file(c));
      expect([whole.includes(HOLD), whole.includes(WATCH)]).toEqual([true, true]);
      const held = situationText(c, true);
      const watched = situationText(c, false);
      expect([held.includes(HOLD), held.includes(WATCH)]).toEqual([true, false]);
      expect([watched.includes(HOLD), watched.includes(WATCH)]).toEqual([false, true]);
      // Every paragraph sent is a paragraph of the file, in the file's order: nothing is written or reworded.
      for (const sent of [held, watched]) {
        const paragraphs = whole.split("\n\n");
        expect(sent.split("\n\n").every((p) => paragraphs.includes(p))).toBe(true);
        expect(paragraphs.filter((p) => sent.split("\n\n").includes(p)).join("\n\n")).toBe(sent);
      }
    }
  });
  it("a skill for one kind of stock has that part alone: a sale, an add and a floor on a holding, a buy on a watch", () => {
    for (const c of ["SALE_FIRED", "ADD_FIRED", "PROTECTION"] as const) expect([file(c).includes(HOLD), file(c).includes(WATCH)]).toEqual([true, false]);
    expect([file("BUY_FIRED").includes(HOLD), file("BUY_FIRED").includes(WATCH)]).toEqual([false, true]);
    expect(situationText("SOLD_ONE_REVIEW", false)).toBe(file("SOLD_ONE_REVIEW"));
  });
  it("one text per code in rank order: the part for the kind on the list, the whole file when the list has both", () => {
    const out = guidanceFor([
      { code: "REVIEW_DUE", held: true },
      { code: "SALE_FIRED", held: true },
      { code: "REVIEW_DUE", held: true },
      { code: "REPORT", held: false },
      { code: "FILING", held: true },
      { code: "FILING", held: false },
    ]);
    expect(Object.keys(out)).toEqual(["SALE_FIRED", "REPORT", "FILING", "REVIEW_DUE"]);
    expect(out.REVIEW_DUE).toBe(situationText("REVIEW_DUE", true));
    expect(out.REPORT).toBe(situationText("REPORT", false));
    expect(out.FILING).toBe(file("FILING"));
  });
  it("promoted to live is its whole file, whatever the stock (expert review 3.5-9: it was text in the table)", () => {
    expect(situationText("PROMOTED_AWAITING", true)).toBe(file("PROMOTED_AWAITING"));
    expect(guidanceFor([{ code: "PROMOTED_AWAITING", held: false }]).PROMOTED_AWAITING).toBe(file("PROMOTED_AWAITING"));
  });
});

describe("what the skills say", () => {
  it("on a watch, a review, a report and news can each end in a buy: the case holding or stronger and the playbook's buy true today", () => {
    for (const c of ["REVIEW_DUE", "REPORT", "NEWS"] as const) {
      const watch = situationText(c, false);
      expect([c, watch.includes("the case is stronger and the playbook's buy is true today: propose the buy") || watch.includes("The case is stronger and the playbook's buy is true today: propose the buy") || watch.includes("Its own buy is true today, the case holds: propose the buy") || watch.includes("Stronger, its own buy true today: propose the buy")]).toEqual([c, true]);
      expect([c, situationText(c, true).includes("propose the buy")]).toEqual([c, false]);
    }
  });
  it("news or a big move: what happened and when, whose move it was, which line of the case, what follows; a fall with the group leaves the floor; a working floor only moves up", () => {
    const news = file("NEWS");
    for (const words of [
      "1. What happened, and when?",
      "against the stock's price and volume since",
      "A report or filing since the last close is usually why.",
      "2. Whose move was it? Set the stock's day beside its group's and the S&P's.",
      "A move far past its group's is the company's own, headline or not.",
      "Heavy volume with no news still means big holders are trading",
      "3. Which line of the case does it touch?",
      "Name it, or say none",
      "4. What follows?",
      "A fall with its group touches no line: the floor and sell triggers stand.",
      "Where the playbook adds on weakness and the case holds, it may add.",
    ]) expect([words, news.includes(words)]).toEqual([words, true]);
  });
  it("a filing: a late report or a sudden exit at the top with an investigation, the auditor or the numbers behind it is a sale", () => {
    const held = situationText("FILING", true);
    for (const words of ["A late report, or a chief executive or finance chief leaving suddenly: find the stated reason.", "An investigation, the auditor or the numbers behind it: propose the sale, as for a restatement.", "A planned succession changes nothing."]) expect([words, held.includes(words)]).toEqual([words, true]);
  });
  it("a buy: a quiet pullback's buy crossed by a big gap is not that buy, and a report since the last close comes first", () => {
    const buy = situationText("BUY_FIRED", false);
    for (const words of ["A report or news since the last close", "A quiet pullback's buy crossed by a big gap isn't that buy: wait for the gap to settle."]) expect([words, buy.includes(words)]).toEqual([words, true]);
  });
  it("the review is a full check set ahead of time: what no trigger caught, what is coming, and whether a watch still earns its place (expert review 3.4, 3.4-5)", () => {
    const review = file("REVIEW_DUE");
    for (const words of [
      "A Review you set ahead of time came due. Its reason says what to answer.",
      "Read it as it trades now: what setup is it forming (a base, a flag, a gap that held, a pullback), and which playbook from your list fits it?",
      "Another playbook fits it, or the setup its reason names is starting: move it onto that one.",
      "1. What did the stock do since your last note that set off nothing?",
      "5. What is coming, and is a trigger set for it",
      "propose the playbook's planned sale; hold only on new evidence.",
      "a failure sign of its playbook happened, or its time limit came with the stock not working",
      "The stock is working: raise the floor or add as its playbook says.",
      "Slipping, nothing broken: name what you wait for, and set the sale at the price that ends the wait.",
      "Would you buy it today? If not, what holds it?",
      "No closer to its buy than a month ago, nothing coming: say why it still earns its place, or stop watching.",
      "Otherwise move its buy to where the chart now puts it, or leave it.",
      "A price Review that gives the same answer twice: move it to the price that would change your answer, or take it off.",
      "Its month against the S&P and its sector",
      "no change is an answer",
    ]) expect([words, review.includes(words)]).toEqual([words, true]);
    // A report or a filing is a thing to read here, never the review's kind: those reviews go to their own skills.
    expect(review.match(/report (came|is out|day)|filing (came|landed)|no view|write-up|Writer reads|restatement|Nothing may have happened|change a trigger or say/gi)).toBeNull();
  });
  it("a sale: that the trigger was the decision is Reading a stock's, once (expert review F1-19); the review says why we planned to sell there, holds only on evidence the stock should go well higher; after the owner declines the sale the stop stays: raise it or sell again, never lower it (the owner, Dec 4); a lapsed sale is one nobody answered: propose it again or set a working floor, never stand by a sale that is not there", () => {
    for (const words of ["1. Why did we plan to sell here?", "3. What is new today", "evidence the stock should go well above what we expected", "Hold only on that new evidence.", "Did the owner decline this sale? Read their words.", "After the owner declines the sale, the stop stays where it is: raise it, or propose the sale again with today's reasons, quoting the owner; never lower it.", "or the sale lapsed, and the price is still past it.", "A lapsed sale is one the owner never answered: no proposal waits for the owner, nothing was decided, and the stock sits past its floor with nothing protecting it.", "Propose it again with today's reasons, or set a working floor under today's price, inside the analyst's widest stop, and say in numbers why the stock is held; standing by a sale that is not there is neither.", "Far under the floor in a market flush, sell as the playbook's rules say"]) expect([words, file("SALE_FIRED").includes(words)]).toEqual([words, true]);
    expect(file("SALE_FIRED")).not.toMatch(/KPI|let it lapse|made while calm|Nothing in the business broke/);
    expect(instructionText("rules.md")).toContain("A sale at a price needs nothing in the business to break: a floor is where the buy said we were wrong, and a give-back protects a gain the stock already made.");
    for (const c of SKILLS) expect([c, /lower (the|a) (floor|sale price)|move the floor down|loosen/i.test(file(c))]).toEqual([c, false]);
  });
  it("a report coming: a floor doesn't hold through it; what to do before it, a hold, a trim, a sale or a buy, is the playbook's (gap g-style-rules-shared)", () => {
    const held = situationText("REPORT_AHEAD", true);
    for (const words of [
      "3. How far does this stock usually move on a report day?",
      "A floor does not hold through a report: the stock can open past it, and the gap is the loss.",
      "Do what the playbook's rules say before a report, set against the gain and that usual move: hold through it, or sell or trim before it.",
      "Add into a report only where the playbook's rules buy before one.",
    ]) expect([words, held.includes(words)]).toEqual([words, true]);
    expect(situationText("REPORT_AHEAD", false)).toContain("The playbook's rules say whether a buy waits out the report or may come before it.");
  });
  it("a report out: how the stock took it can be a sale, beat or miss; a beat on costs, a miss it shrugged off, no buy on a beat alone", () => {
    const held = situationText("REPORT", true);
    for (const words of [
      "3. How did the stock take it: the gap, the volume, and where it closed in the day's range?",
      "A gap down on heavy volume that closes near the day's low tends to keep falling for weeks, beat or miss: do what the playbook's rules say, a sale or a stay floored under that day's low.",
      "A miss the stock shrugged off stays, floored under structure: say what would change your mind.",
      "A profit beat with revenue short came from costs: raise nothing on it.",
      "A beat alone is no reason to buy, nor a miss alone to sell.",
    ]) expect([words, held.includes(words)]).toEqual([words, true]);
    expect(situationText("REPORT", false)).toContain("A beat alone is no reason to buy, nor a miss alone to sell.");
  });
  it("no skill carries one trading style's rule: the playbook's rules say how it adds, a report, the floor, a flush and after a sale (gap g-style-rules-shared)", () => {
    for (const c of SKILLS) expect([c, /meant for (weeks|years)|weeks-long|below what we paid|averaging into a loser|about 5% under|20-day average, on good volume|lock in a real share/i.test(file(c))]).toEqual([c, false]);
  });
  it("just sold: the four ways it can end", () => {
    for (const words of ["with a buy priced off today's chart", "on a review clock", "with nothing set", "or let it go"]) expect(file("SOLD_ONE_REVIEW")).toContain(words);
  });
});
