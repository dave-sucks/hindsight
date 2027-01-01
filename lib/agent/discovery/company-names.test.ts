/** How a write-up's sentence names a stock by its company, on real titles of December 2026. */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { isAnothers, namesIt } from "./company-names";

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
  ["MP", "MP Materials Corp"],
  ["ATEN", "A10 Networks Inc."],
  ["MU", "Micron Technology, Inc."],
  ["WDAY", "Workday, Inc."],
  ["ESTC", "Elastic N.V."],
  ["HROW", "Harrow, Inc."],
  ["AAPL", "Apple Inc."],
  ["CEG", "Constellation Energy Corp"],
  ["CSCO", "Cisco Systems, Inc."],
  ["NVDA", "NVIDIA Corporation"],
]);

describe("a sentence names a stock", () => {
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

  it.each([
    // An ordinary word is never a name's short word: Applied Materials is not MP Materials.
    ["MP", "Applied Materials Is Up 31% in a Year: Is It Still a Buy?", false],
    ["MP", "Raw materials prices climb", false],
    ["MP", "MP Materials Wins Pentagon Magnet Deal", true],
    // A three-character word with a digit is a name's short word, not the ordinary word after it.
    ["ATEN", "A10 Beats on Security Demand", true],
    ["ATEN", "Arista Networks Raises Its Outlook", false],
    // A name counts written capital first.
    ["V", "New student visa rules hit colleges", false],
    ["TRV", "Holiday travelers face delays", false],
    ["WDAY", "The four-hour workday is coming", false],
    ["WDAY", "WORKDAY CUTS GUIDANCE", true],
    ["ESTC", "Why demand proves elastic", false],
    ["ESTC", "Elastic Jumps After Earnings", true],
    // A name that is an ordinary word is named by its ticker only.
    ["NDAQ", "Nasdaq Prices $1 Billion of Senior Notes", false],
    ["NDAQ", "NDAQ Hits a Record", true],
    // A short ticker directly before "Stock" or "Shares".
    ["MU", "MU Stock Upgraded By Goldman Sachs", true],
    ["MU", "Micron (MU) Beats", true],
    ["MU", "MU Governor Signs Budget", false],
    // The known miss, left as is.
    ["CEG", "Constellation Brands Cuts Its Outlook", true],
  ])("%s: '%s' names it: %s", (ticker, title, named) => {
    expect(namesIt(ticker, NAMES.get(ticker) ?? null)(title)).toBe(named);
  });
});

/** Stories Alpaca filed under these tickers in December 2026, a headline and its summary. */
describe("a story filed under a stock is another company's", () => {
  it.each([
    ["S", "SentinelOne Inc. Class A Common Stock", "Sherritt International Corporation Issues Early Warning Report", true],
    ["IOT", "Samsara Inc.", "Intesa Sanpaolo Raises Price Target for SECO S.p.A.", true],
    ["GEV", "GE Vernova Inc.", "GEVORKYAN, a.s. Launches Share Buyback Program", true],
    ["TMO", "Thermo Fisher Scientific Inc", "Time Out Group plc Announces Annual General Meeting", true],
    ["NOW", "ServiceNow, Inc.", "NowVertical Group Inc. Grants Stock Options to Directors and Officers", true],
    ["EME", "EMCOR Group, Inc.", "Empyrean Energy PLC Reports Half-Year Earnings Results", true],
    // Ours, beside another company in full.
    ["BOX", "Box Inc. Class A Common Stock", "Box, Inc. Names Carahsoft Technology Corp. as 2026 Distribution Partner of the Year", false],
    ["NDAQ", "Nasdaq Inc", "Nasdaq Issues Non-Compliance Notice to ECARX Holdings Inc.", false],
    ["SPCX", "Space Exploration Technologies Corp.", "SpaceX Partners with Qualcomm Inc. for Starlink Mobile Infrastructure", false],
    ["LLY", "Eli Lilly and Co", "Biolojic Design Ltd. Announces Collaboration with Lilly", false],
    // Names no company in full: kept.
    ["NVDA", "NVIDIA Corporation", "US Policy Developments Regarding AI Chip Export Controls", false],
    ["LUXE", "LuxExperience BV", "Mytheresa Opens Luxury Vintage Train-Themed Pop-Up Store in Courchevel", false],
    // No name on file: nothing to tell by.
    ["GPS", null, "Great Plains Metals Corp. Announces Change of Auditor", false],
    // The known miss: the other company by its short name alone.
    ["IOT", "Samsara Inc.", "Mediobanca Raises SECO Target Price", false],
  ])("%s (%s): '%s': %s", (ticker, name, text, anothers) => {
    expect(isAnothers(ticker, name, text)).toBe(anothers);
  });
});
