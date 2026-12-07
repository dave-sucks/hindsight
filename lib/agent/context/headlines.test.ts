/**
 * The Market Reviewer's headlines are filed by the company a title names (gap g-reviewer-headlines). The titles
 * are the Dec 1 and Dec 3, 2026 mornings' feeds as the reviewer was sent them (Fable's read of Dec 3, expert
 * review F3): a feed carries roundups and other companies' news, and a story on one of ours can come in another's.
 */
import { fileHeadlines, namesIt, type Headline } from "./headlines";

const at = (hhmm: string) => new Date(`2026-12-03T${hhmm}:00-05:00`);
const h = (title: string, time = "08:00"): Headline => ({ title, source: "Wire", at: at(time) });
const titles = (m: Map<string, Headline[]>, t: string) => (m.get(t) ?? []).map((x) => x.title);

const NAMES = new Map<string, string>([
  ["ABBV", "AbbVie Inc."],
  ["ACN", "Accenture PLC"],
  ["CRM", "Salesforce, Inc."],
  ["CRWD", "CrowdStrike Holdings, Inc."],
  ["IOT", "Samsara Inc."],
  ["PANW", "Palo Alto Networks, Inc."],
  ["ZTS", "Zoetis Inc"],
  ["LLY", "Eli Lilly and Co"],
  ["GEV", "GE Vernova Inc."],
  ["GD", "General Dynamics Corp"],
  ["NDAQ", "Nasdaq Inc"],
  ["MA", "Mastercard Incorporated"],
  ["V", "Visa Inc."],
  ["TRV", "The Travelers Companies, Inc."],
  ["AXGN", "AxoGen, Inc."],
]);

describe("a headline is filed under each of our stocks its title names (gap g-reviewer-headlines)", () => {
  it("Dec 3: other companies' news and roundups drop out, and Salesforce's beat moves from Samsara's feed to CRM", () => {
    const feeds = new Map<string, Headline[]>([
      ["ABBV", [h("Natera Short Interest Climbs Following Q3 Results", "07:00"), h("Why Johnson & Johnson's Dividend Has Less Slack", "06:15")]],
      ["ACN", [h("Murata Manufacturing (TSE:6981) Expands AI Factory Plans, Is It Still Undervalued?", "06:14"), h("Accenture Federal Services Partners With Reflection to Deploy Open-Weight AI Across US Government Agencies", "06:06")]],
      ["CRM", [h("FUNDINGO Ranks #23 Among Los Angeles County's Fastest-Growing Private Companies in 2026", "09:00"), h("Stock Market Today: Anthropic Hits Record High as Cyber Stocks Soar, Bitcoin Slides", "08:58")]],
      ["IOT", [h("Samsara Expands Orchestration Layer to Autonomous Assets", "09:00"), h("Salesforce (CRM) Beats Q3 Earnings and Revenue Estimates", "08:10")]],
      ["PANW", [h("Palo Alto, CrowdStrike and Cloudflare Just Got an Unexpected AI Boost. Which Stock Has More to Gain?", "08:54"), h("Stock Market Today: Dow Skids As Bitcoin Dives, Cybersecurity Stocks Jump; Huang Faces Senate (Live Coverage)", "08:52"), h("Zscaler Stock Soars After NSA Urges Post-Quantum Cryptography", "08:51")]],
      ["CRWD", []],
      ["AXGN", [h("Is Alto Neuroscience, Inc. (ANRO) Stock Outpacing Its Medical Peers This Year?", "08:40")]],
    ]);
    const filed = fileHeadlines(feeds, NAMES, ["ABBV", "ACN", "AXGN", "CRM", "CRWD", "IOT", "PANW"]);
    expect(titles(filed, "ABBV")).toEqual([]);
    expect(titles(filed, "ACN")).toEqual(["Accenture Federal Services Partners With Reflection to Deploy Open-Weight AI Across US Government Agencies"]);
    expect(titles(filed, "CRM")).toEqual(["Salesforce (CRM) Beats Q3 Earnings and Revenue Estimates"]);
    expect(titles(filed, "IOT")).toEqual(["Samsara Expands Orchestration Layer to Autonomous Assets"]);
    const cyber = "Palo Alto, CrowdStrike and Cloudflare Just Got an Unexpected AI Boost. Which Stock Has More to Gain?";
    expect(titles(filed, "PANW")).toEqual([cyber]);
    expect(titles(filed, "CRWD")).toEqual([cyber]);
    // "Alto" alone is not Palo Alto, and AxoGen's feed held only another company's story.
    expect(titles(filed, "AXGN")).toEqual([]);
  });

  it("Dec 1: Burry's bet against PANW and CRWD, filed under Zoetis, reaches both; Zoetis keeps its own news", () => {
    const feeds = new Map<string, Headline[]>([
      ["ZTS", [h("Zoetis Launches Vetscan OmniMax, a Multi-Modal In-Clinic Veterinary Chemistry Analyzer", "08:00"), h("Michael Burry Plans To Bet Against PANW and CRWD, While Revealing 10 Short Positions", "07:00")]],
      ["PANW", [h("S&P 500 Premarket Movers: Gainers and Losers", "08:36"), h("Anthropic Stock Is Trending Today: What's Going On?", "07:50")]],
    ]);
    const filed = fileHeadlines(feeds, NAMES, ["CRWD", "PANW", "ZTS"]);
    expect(titles(filed, "PANW")).toEqual(["Michael Burry Plans To Bet Against PANW and CRWD, While Revealing 10 Short Positions"]);
    expect(titles(filed, "CRWD")).toEqual(["Michael Burry Plans To Bet Against PANW and CRWD, While Revealing 10 Short Positions"]);
    expect(titles(filed, "ZTS")).toEqual(["Zoetis Launches Vetscan OmniMax, a Multi-Modal In-Clinic Veterinary Chemistry Analyzer"]);
    // CRWD's own feed wasn't read here: it is listed because a title names it.
    expect(filed.has("CRWD")).toBe(true);
  });

  it("newest first, one per title, at most three", () => {
    const feeds = new Map<string, Headline[]>([
      ["MA", [h("Mastercard one", "06:00"), h("Mastercard two", "07:00"), h("Mastercard three", "08:00"), h("Mastercard four", "09:00")]],
      ["V", [h("Mastercard four", "09:00"), h("Mastercard Soars 39.5% in 6 Months, Outruns Visa & AmEx: Buy or Wait?", "08:31")]],
    ]);
    const filed = fileHeadlines(feeds, NAMES, ["MA", "V"]);
    expect(titles(filed, "MA")).toEqual(["Mastercard four", "Mastercard Soars 39.5% in 6 Months, Outruns Visa & AmEx: Buy or Wait?", "Mastercard three"]);
    expect(titles(filed, "V")).toEqual(["Mastercard Soars 39.5% in 6 Months, Outruns Visa & AmEx: Buy or Wait?"]);
  });

  it.each([
    ["LLY", "'Eli Lilly Japan eyes Mounjaro supply curbs to counter weight-loss use'- Nikkei Asia", true],
    ["LLY", "Biolojic Design Announces Multi-Target Collaboration with Lilly", true],
    ["LLY", "Biotech ETF Gains 13% in Two Weeks as December's Medical Meetings Near", false],
    ["GEV", "GE Vernova Soars 15% in a Week as Morgan Stanley Says the Next Leg of the Bull Market Is Beginning", true],
    ["GD", "Is General Dynamics Stock Outperforming the S&P 500?", true],
    ["GD", "General Motors Recalls 40,000 Trucks", false],
    ["NDAQ", "Nasdaq 100 Rises as Bloom Energy Soars 17%: Stock Market Today", false],
    ["NDAQ", "Nasdaq (NDAQ) Partners With Mizuho", true],
    ["MA", "MA Governor Signs Budget", false],
    ["MA", "Is Mastercard (MA) a Buy?", true],
    ["V", "Visa Completes Acquisition of BioCatch", true],
    ["V", "Trump Floats New V-Shaped Recovery", false],
    ["TRV", "The Dow Posts a Seventh Straight Gain, Its Longest Run Since May 2025", false],
    ["TRV", "Travelers Beats on Catastrophe Losses", true],
    ["CRWD", "CrowdStrike's Falcon Wins Again", true],
    ["PANW", "Cathie Wood Trims $PANW", true],
  ])("%s: '%s' names it: %s", (ticker, title, named) => {
    expect(namesIt(ticker, NAMES.get(ticker) ?? null)(title)).toBe(named);
  });
});
