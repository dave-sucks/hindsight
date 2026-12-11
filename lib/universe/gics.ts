/**
 * gics.ts: the one list of where a company sits, GICS (MSCI and S&P), as
 * revised in March 2023. 11 sectors, 25 industry groups, 74 industries,
 * 163 sub-industries. One 8-digit code holds all four levels (MU:
 * 45 sector, 4530 group, 453010 industry, 45301020 sub-industry), so a stock
 * stores only its sub-industry code (`StockInfo.gicsSubIndustry`) and every
 * other level is read from here, never stored apart.
 *
 * Each level carries its fund where a liquid one tracks it: the 11 Select
 * Sector SPDRs for the sectors, and an industry fund (SMH, IGV, XBI…) where
 * one exists. Expert review 1.14 (cards 1.14-2, 1.14-9, 1.14-10).
 *
 * This is the only list. Nothing else names a sector, an industry or a fund
 * for one.
 */

export interface GicsNode {
  code: string;
  name: string;
  /** The fund that tracks this level, where a liquid one exists. */
  fund?: string;
}

/** The 11 sectors (2-digit codes), each with its Select Sector SPDR. */
export const GICS_SECTOR_NODES: readonly GicsNode[] = [
  { code: "10", name: "Energy", fund: "XLE" },
  { code: "15", name: "Materials", fund: "XLB" },
  { code: "20", name: "Industrials", fund: "XLI" },
  { code: "25", name: "Consumer Discretionary", fund: "XLY" },
  { code: "30", name: "Consumer Staples", fund: "XLP" },
  { code: "35", name: "Health Care", fund: "XLV" },
  { code: "40", name: "Financials", fund: "XLF" },
  { code: "45", name: "Information Technology", fund: "XLK" },
  { code: "50", name: "Communication Services", fund: "XLC" },
  { code: "55", name: "Utilities", fund: "XLU" },
  { code: "60", name: "Real Estate", fund: "XLRE" },
];

/** The 25 industry groups (4-digit codes). */
export const GICS_GROUP_NODES: readonly GicsNode[] = [
  { code: "1010", name: "Energy" },
  { code: "1510", name: "Materials" },
  { code: "2010", name: "Capital Goods" },
  { code: "2020", name: "Commercial & Professional Services" },
  { code: "2030", name: "Transportation", fund: "IYT" },
  { code: "2510", name: "Automobiles & Components" },
  { code: "2520", name: "Consumer Durables & Apparel" },
  { code: "2530", name: "Consumer Services" },
  { code: "2550", name: "Consumer Discretionary Distribution & Retail", fund: "XRT" },
  { code: "3010", name: "Consumer Staples Distribution & Retail" },
  { code: "3020", name: "Food, Beverage & Tobacco" },
  { code: "3030", name: "Household & Personal Products" },
  { code: "3510", name: "Health Care Equipment & Services" },
  { code: "3520", name: "Pharmaceuticals, Biotechnology & Life Sciences" },
  { code: "4010", name: "Banks" },
  { code: "4020", name: "Financial Services" },
  { code: "4030", name: "Insurance" },
  { code: "4510", name: "Software & Services" },
  { code: "4520", name: "Technology Hardware & Equipment" },
  { code: "4530", name: "Semiconductors & Semiconductor Equipment" },
  { code: "5010", name: "Telecommunication Services" },
  { code: "5020", name: "Media & Entertainment" },
  { code: "5510", name: "Utilities" },
  { code: "6010", name: "Equity Real Estate Investment Trusts (REITs)" },
  { code: "6020", name: "Real Estate Management & Development" },
];

/** The 74 industries (6-digit codes). */
export const GICS_INDUSTRY_NODES: readonly GicsNode[] = [
  { code: "101010", name: "Energy Equipment & Services", fund: "OIH" },
  { code: "101020", name: "Oil, Gas & Consumable Fuels", fund: "XOP" },
  { code: "151010", name: "Chemicals" },
  { code: "151020", name: "Construction Materials" },
  { code: "151030", name: "Containers & Packaging" },
  { code: "151040", name: "Metals & Mining", fund: "XME" },
  { code: "151050", name: "Paper & Forest Products" },
  { code: "201010", name: "Aerospace & Defense", fund: "XAR" },
  { code: "201020", name: "Building Products", fund: "XHB" },
  { code: "201030", name: "Construction & Engineering" },
  { code: "201040", name: "Electrical Equipment" },
  { code: "201050", name: "Industrial Conglomerates" },
  { code: "201060", name: "Machinery" },
  { code: "201070", name: "Trading Companies & Distributors" },
  { code: "202010", name: "Commercial Services & Supplies" },
  { code: "202020", name: "Professional Services" },
  { code: "203010", name: "Air Freight & Logistics" },
  { code: "203020", name: "Passenger Airlines", fund: "JETS" },
  { code: "203030", name: "Marine Transportation" },
  { code: "203040", name: "Ground Transportation" },
  { code: "203050", name: "Transportation Infrastructure" },
  { code: "251010", name: "Automobile Components" },
  { code: "251020", name: "Automobiles" },
  { code: "252010", name: "Household Durables" },
  { code: "252020", name: "Leisure Products" },
  { code: "252030", name: "Textiles, Apparel & Luxury Goods" },
  { code: "253010", name: "Hotels, Restaurants & Leisure" },
  { code: "253020", name: "Diversified Consumer Services" },
  { code: "255010", name: "Distributors" },
  { code: "255030", name: "Broadline Retail" },
  { code: "255040", name: "Specialty Retail" },
  { code: "301010", name: "Consumer Staples Distribution & Retail" },
  { code: "302010", name: "Beverages" },
  { code: "302020", name: "Food Products" },
  { code: "302030", name: "Tobacco" },
  { code: "303010", name: "Household Products" },
  { code: "303020", name: "Personal Care Products" },
  { code: "351010", name: "Health Care Equipment & Supplies", fund: "IHI" },
  { code: "351020", name: "Health Care Providers & Services", fund: "IHF" },
  { code: "351030", name: "Health Care Technology" },
  { code: "352010", name: "Biotechnology", fund: "XBI" },
  { code: "352020", name: "Pharmaceuticals", fund: "XPH" },
  { code: "352030", name: "Life Sciences Tools & Services" },
  { code: "401010", name: "Banks", fund: "KBE" },
  { code: "402010", name: "Financial Services" },
  { code: "402020", name: "Consumer Finance" },
  { code: "402030", name: "Capital Markets", fund: "KCE" },
  { code: "402040", name: "Mortgage Real Estate Investment Trusts (REITs)" },
  { code: "403010", name: "Insurance", fund: "KIE" },
  { code: "451020", name: "IT Services" },
  { code: "451030", name: "Software", fund: "IGV" },
  { code: "452010", name: "Communications Equipment" },
  { code: "452020", name: "Technology Hardware, Storage & Peripherals" },
  { code: "452030", name: "Electronic Equipment, Instruments & Components" },
  { code: "453010", name: "Semiconductors & Semiconductor Equipment", fund: "SMH" },
  { code: "501010", name: "Diversified Telecommunication Services" },
  { code: "501020", name: "Wireless Telecommunication Services" },
  { code: "502010", name: "Media" },
  { code: "502020", name: "Entertainment" },
  { code: "502030", name: "Interactive Media & Services" },
  { code: "551010", name: "Electric Utilities" },
  { code: "551020", name: "Gas Utilities" },
  { code: "551030", name: "Multi-Utilities" },
  { code: "551040", name: "Water Utilities" },
  { code: "551050", name: "Independent Power and Renewable Electricity Producers" },
  { code: "601010", name: "Diversified REITs" },
  { code: "601025", name: "Industrial REITs" },
  { code: "601030", name: "Hotel & Resort REITs" },
  { code: "601040", name: "Office REITs" },
  { code: "601050", name: "Health Care REITs" },
  { code: "601060", name: "Residential REITs" },
  { code: "601070", name: "Retail REITs" },
  { code: "601080", name: "Specialized REITs" },
  { code: "602010", name: "Real Estate Management & Development" },
];

/** The 163 sub-industries (8-digit codes). */
export const GICS_SUB_INDUSTRY_NODES: readonly GicsNode[] = [
  { code: "10101010", name: "Oil & Gas Drilling" },
  { code: "10101020", name: "Oil & Gas Equipment & Services" },
  { code: "10102010", name: "Integrated Oil & Gas" },
  { code: "10102020", name: "Oil & Gas Exploration & Production" },
  { code: "10102030", name: "Oil & Gas Refining & Marketing" },
  { code: "10102040", name: "Oil & Gas Storage & Transportation" },
  { code: "10102050", name: "Coal & Consumable Fuels" },
  { code: "15101010", name: "Commodity Chemicals" },
  { code: "15101020", name: "Diversified Chemicals" },
  { code: "15101030", name: "Fertilizers & Agricultural Chemicals" },
  { code: "15101040", name: "Industrial Gases" },
  { code: "15101050", name: "Specialty Chemicals" },
  { code: "15102010", name: "Construction Materials" },
  { code: "15103010", name: "Metal, Glass & Plastic Containers" },
  { code: "15103020", name: "Paper & Plastic Packaging Products & Materials" },
  { code: "15104010", name: "Aluminum" },
  { code: "15104020", name: "Diversified Metals & Mining" },
  { code: "15104025", name: "Copper" },
  { code: "15104030", name: "Gold", fund: "GDX" },
  { code: "15104040", name: "Precious Metals & Minerals" },
  { code: "15104045", name: "Silver" },
  { code: "15104050", name: "Steel" },
  { code: "15105010", name: "Forest Products" },
  { code: "15105020", name: "Paper Products" },
  { code: "20101010", name: "Aerospace & Defense" },
  { code: "20102010", name: "Building Products" },
  { code: "20103010", name: "Construction & Engineering" },
  { code: "20104010", name: "Electrical Components & Equipment" },
  { code: "20104020", name: "Heavy Electrical Equipment" },
  { code: "20105010", name: "Industrial Conglomerates" },
  { code: "20106010", name: "Construction Machinery & Heavy Transportation Equipment" },
  { code: "20106015", name: "Agricultural & Farm Machinery" },
  { code: "20106020", name: "Industrial Machinery & Supplies & Components" },
  { code: "20107010", name: "Trading Companies & Distributors" },
  { code: "20201010", name: "Commercial Printing" },
  { code: "20201050", name: "Environmental & Facilities Services" },
  { code: "20201060", name: "Office Services & Supplies" },
  { code: "20201070", name: "Diversified Support Services" },
  { code: "20201080", name: "Security & Alarm Services" },
  { code: "20202010", name: "Human Resource & Employment Services" },
  { code: "20202020", name: "Research & Consulting Services" },
  { code: "20202030", name: "Data Processing & Outsourced Services" },
  { code: "20301010", name: "Air Freight & Logistics" },
  { code: "20302010", name: "Passenger Airlines" },
  { code: "20303010", name: "Marine Transportation" },
  { code: "20304010", name: "Rail Transportation" },
  { code: "20304030", name: "Cargo Ground Transportation" },
  { code: "20304040", name: "Passenger Ground Transportation" },
  { code: "20305010", name: "Airport Services" },
  { code: "20305020", name: "Highways & Railtracks" },
  { code: "20305030", name: "Marine Ports & Services" },
  { code: "25101010", name: "Automotive Parts & Equipment" },
  { code: "25101020", name: "Tires & Rubber" },
  { code: "25102010", name: "Automobile Manufacturers" },
  { code: "25102020", name: "Motorcycle Manufacturers" },
  { code: "25201010", name: "Consumer Electronics" },
  { code: "25201020", name: "Home Furnishings" },
  { code: "25201030", name: "Homebuilding", fund: "ITB" },
  { code: "25201040", name: "Household Appliances" },
  { code: "25201050", name: "Housewares & Specialties" },
  { code: "25202010", name: "Leisure Products" },
  { code: "25203010", name: "Apparel, Accessories & Luxury Goods" },
  { code: "25203020", name: "Footwear" },
  { code: "25203030", name: "Textiles" },
  { code: "25301010", name: "Casinos & Gaming" },
  { code: "25301020", name: "Hotels, Resorts & Cruise Lines" },
  { code: "25301030", name: "Leisure Facilities" },
  { code: "25301040", name: "Restaurants" },
  { code: "25302010", name: "Education Services" },
  { code: "25302020", name: "Specialized Consumer Services" },
  { code: "25501010", name: "Distributors" },
  { code: "25503030", name: "Broadline Retail" },
  { code: "25504010", name: "Apparel Retail" },
  { code: "25504020", name: "Computer & Electronics Retail" },
  { code: "25504030", name: "Home Improvement Retail" },
  { code: "25504040", name: "Other Specialty Retail" },
  { code: "25504050", name: "Automotive Retail" },
  { code: "25504060", name: "Homefurnishing Retail" },
  { code: "30101010", name: "Drug Retail" },
  { code: "30101020", name: "Food Distributors" },
  { code: "30101030", name: "Food Retail" },
  { code: "30101040", name: "Consumer Staples Merchandise Retail" },
  { code: "30201010", name: "Brewers" },
  { code: "30201020", name: "Distillers & Vintners" },
  { code: "30201030", name: "Soft Drinks & Non-alcoholic Beverages" },
  { code: "30202010", name: "Agricultural Products & Services" },
  { code: "30202030", name: "Packaged Foods & Meats" },
  { code: "30203010", name: "Tobacco" },
  { code: "30301010", name: "Household Products" },
  { code: "30302010", name: "Personal Care Products" },
  { code: "35101010", name: "Health Care Equipment" },
  { code: "35101020", name: "Health Care Supplies" },
  { code: "35102010", name: "Health Care Distributors" },
  { code: "35102015", name: "Health Care Services" },
  { code: "35102020", name: "Health Care Facilities" },
  { code: "35102030", name: "Managed Health Care" },
  { code: "35103010", name: "Health Care Technology" },
  { code: "35201010", name: "Biotechnology" },
  { code: "35202010", name: "Pharmaceuticals" },
  { code: "35203010", name: "Life Sciences Tools & Services" },
  { code: "40101010", name: "Diversified Banks" },
  { code: "40101015", name: "Regional Banks", fund: "KRE" },
  { code: "40201020", name: "Diversified Financial Services" },
  { code: "40201030", name: "Multi-Sector Holdings" },
  { code: "40201040", name: "Specialized Finance" },
  { code: "40201050", name: "Commercial & Residential Mortgage Finance" },
  { code: "40201060", name: "Transaction & Payment Processing Services" },
  { code: "40202010", name: "Consumer Finance" },
  { code: "40203010", name: "Asset Management & Custody Banks" },
  { code: "40203020", name: "Investment Banking & Brokerage" },
  { code: "40203030", name: "Diversified Capital Markets" },
  { code: "40203040", name: "Financial Exchanges & Data" },
  { code: "40204010", name: "Mortgage REITs" },
  { code: "40301010", name: "Insurance Brokers" },
  { code: "40301020", name: "Life & Health Insurance" },
  { code: "40301030", name: "Multi-line Insurance" },
  { code: "40301040", name: "Property & Casualty Insurance" },
  { code: "40301050", name: "Reinsurance" },
  { code: "45102010", name: "IT Consulting & Other Services" },
  { code: "45102030", name: "Internet Services & Infrastructure" },
  { code: "45103010", name: "Application Software" },
  { code: "45103020", name: "Systems Software" },
  { code: "45201020", name: "Communications Equipment" },
  { code: "45202030", name: "Technology Hardware, Storage & Peripherals" },
  { code: "45203010", name: "Electronic Equipment & Instruments" },
  { code: "45203015", name: "Electronic Components" },
  { code: "45203020", name: "Electronic Manufacturing Services" },
  { code: "45203030", name: "Technology Distributors" },
  { code: "45301010", name: "Semiconductor Materials & Equipment" },
  { code: "45301020", name: "Semiconductors" },
  { code: "50101010", name: "Alternative Carriers" },
  { code: "50101020", name: "Integrated Telecommunication Services" },
  { code: "50102010", name: "Wireless Telecommunication Services" },
  { code: "50201010", name: "Advertising" },
  { code: "50201020", name: "Broadcasting" },
  { code: "50201030", name: "Cable & Satellite" },
  { code: "50201040", name: "Publishing" },
  { code: "50202010", name: "Movies & Entertainment" },
  { code: "50202020", name: "Interactive Home Entertainment" },
  { code: "50203010", name: "Interactive Media & Services" },
  { code: "55101010", name: "Electric Utilities" },
  { code: "55102010", name: "Gas Utilities" },
  { code: "55103010", name: "Multi-Utilities" },
  { code: "55104010", name: "Water Utilities" },
  { code: "55105010", name: "Independent Power Producers & Energy Traders" },
  { code: "55105020", name: "Renewable Electricity" },
  { code: "60101010", name: "Diversified REITs" },
  { code: "60102510", name: "Industrial REITs" },
  { code: "60103010", name: "Hotel & Resort REITs" },
  { code: "60104010", name: "Office REITs" },
  { code: "60105010", name: "Health Care REITs" },
  { code: "60106010", name: "Multi-Family Residential REITs" },
  { code: "60106020", name: "Single-Family Residential REITs" },
  { code: "60107010", name: "Retail REITs" },
  { code: "60108010", name: "Other Specialized REITs" },
  { code: "60108020", name: "Self-Storage REITs" },
  { code: "60108030", name: "Telecom Tower REITs" },
  { code: "60108040", name: "Timber REITs" },
  { code: "60108050", name: "Data Center REITs" },
  { code: "60201010", name: "Diversified Real Estate Activities" },
  { code: "60201020", name: "Real Estate Operating Companies" },
  { code: "60201030", name: "Real Estate Development" },
  { code: "60201040", name: "Real Estate Services" },
];

/** The 163 sub-industry codes, for a closed list a tool field or a form picks from. */
export const GICS_SUB_INDUSTRY_CODES = [
  "10101010",
  "10101020",
  "10102010",
  "10102020",
  "10102030",
  "10102040",
  "10102050",
  "15101010",
  "15101020",
  "15101030",
  "15101040",
  "15101050",
  "15102010",
  "15103010",
  "15103020",
  "15104010",
  "15104020",
  "15104025",
  "15104030",
  "15104040",
  "15104045",
  "15104050",
  "15105010",
  "15105020",
  "20101010",
  "20102010",
  "20103010",
  "20104010",
  "20104020",
  "20105010",
  "20106010",
  "20106015",
  "20106020",
  "20107010",
  "20201010",
  "20201050",
  "20201060",
  "20201070",
  "20201080",
  "20202010",
  "20202020",
  "20202030",
  "20301010",
  "20302010",
  "20303010",
  "20304010",
  "20304030",
  "20304040",
  "20305010",
  "20305020",
  "20305030",
  "25101010",
  "25101020",
  "25102010",
  "25102020",
  "25201010",
  "25201020",
  "25201030",
  "25201040",
  "25201050",
  "25202010",
  "25203010",
  "25203020",
  "25203030",
  "25301010",
  "25301020",
  "25301030",
  "25301040",
  "25302010",
  "25302020",
  "25501010",
  "25503030",
  "25504010",
  "25504020",
  "25504030",
  "25504040",
  "25504050",
  "25504060",
  "30101010",
  "30101020",
  "30101030",
  "30101040",
  "30201010",
  "30201020",
  "30201030",
  "30202010",
  "30202030",
  "30203010",
  "30301010",
  "30302010",
  "35101010",
  "35101020",
  "35102010",
  "35102015",
  "35102020",
  "35102030",
  "35103010",
  "35201010",
  "35202010",
  "35203010",
  "40101010",
  "40101015",
  "40201020",
  "40201030",
  "40201040",
  "40201050",
  "40201060",
  "40202010",
  "40203010",
  "40203020",
  "40203030",
  "40203040",
  "40204010",
  "40301010",
  "40301020",
  "40301030",
  "40301040",
  "40301050",
  "45102010",
  "45102030",
  "45103010",
  "45103020",
  "45201020",
  "45202030",
  "45203010",
  "45203015",
  "45203020",
  "45203030",
  "45301010",
  "45301020",
  "50101010",
  "50101020",
  "50102010",
  "50201010",
  "50201020",
  "50201030",
  "50201040",
  "50202010",
  "50202020",
  "50203010",
  "55101010",
  "55102010",
  "55103010",
  "55104010",
  "55105010",
  "55105020",
  "60101010",
  "60102510",
  "60103010",
  "60104010",
  "60105010",
  "60106010",
  "60106020",
  "60107010",
  "60108010",
  "60108020",
  "60108030",
  "60108040",
  "60108050",
  "60201010",
  "60201020",
  "60201030",
  "60201040",
] as const;

export type GicsSubIndustryCode = (typeof GICS_SUB_INDUSTRY_CODES)[number];

/** The 11 sector names, in code order. The analysts' sector setting picks from these. */
export const GICS_SECTORS = [
  "Energy",
  "Materials",
  "Industrials",
  "Consumer Discretionary",
  "Consumer Staples",
  "Health Care",
  "Financials",
  "Information Technology",
  "Communication Services",
  "Utilities",
  "Real Estate",
] as const;

export type GicsSector = (typeof GICS_SECTORS)[number];

const BY_CODE = new Map<string, GicsNode>(
  [...GICS_SECTOR_NODES, ...GICS_GROUP_NODES, ...GICS_INDUSTRY_NODES, ...GICS_SUB_INDUSTRY_NODES].map((n) => [n.code, n]),
);

/** A stock's place at every level, read from its sub-industry code. */
export interface GicsPlace {
  sector: GicsNode & { name: GicsSector };
  industryGroup: GicsNode;
  industry: GicsNode;
  subIndustry: GicsNode;
}

/** Is this one of the 163 sub-industry codes? */
export function isGicsSubIndustry(code: string | null | undefined): code is GicsSubIndustryCode {
  return code != null && code.length === 8 && BY_CODE.has(code);
}

/**
 * The four levels of a sub-industry code, or null for a code that isn't one
 * of the 163 (or none at all: a stock not yet classified).
 */
export function gicsPlace(code: string | null | undefined): GicsPlace | null {
  if (!isGicsSubIndustry(code)) return null;
  return {
    sector: BY_CODE.get(code.slice(0, 2))! as GicsPlace["sector"],
    industryGroup: BY_CODE.get(code.slice(0, 4))!,
    industry: BY_CODE.get(code.slice(0, 6))!,
    subIndustry: BY_CODE.get(code)!,
  };
}

/** The fund a stock is measured against, and the group of companies it tracks. */
export interface GicsFund {
  fund: string;
  /** The level's name: "Semiconductors & Semiconductor Equipment", "Regional Banks", "Health Care". */
  name: string;
}

/**
 * A stock's own group's fund (expert review 1.14-9): the closest level that
 * has one, from the sub-industry up (KRE for a regional bank, SMH for a chip
 * maker, IYT for a railroad), and the sector's SPDR where no finer fund
 * tracks it. The one place a stock's fund is chosen.
 */
export function gicsFundFor(code: string | null | undefined): GicsFund | null {
  const place = gicsPlace(code);
  if (!place) return null;
  for (const n of [place.subIndustry, place.industry, place.industryGroup, place.sector]) {
    if (n.fund) return { fund: n.fund, name: n.name };
  }
  return null;
}

/**
 * A stock's industry as the stock table names it: the industry, then its own group's fund (`gicsFundFor`), the ticker
 * the industries board lists it under. The board lists each fund at the level it tracks, so a stock whose fund tracks
 * another level (IYT, XRT, GDX, ITB, KRE) is found on it by the fund (the ER-150 review). Null for a code we don't know.
 */
export function gicsIndustryCell(code: string | null | undefined): string | null {
  const place = gicsPlace(code);
  if (!place) return null;
  const fund = gicsFundFor(code);
  return fund ? `${place.industry.name} (${fund.fund})` : place.industry.name;
}

/** One fund in the table, with the level and the group it tracks. */
export interface GicsFundRow {
  fund: string;
  name: string;
  level: "sector" | "industry group" | "industry" | "sub-industry";
  code: string;
}

/** Every fund the table names, sectors first, then the finer funds in code order: the funds board (expert review 1.14-10). */
export const GICS_FUNDS: readonly GicsFundRow[] = [
  ...GICS_SECTOR_NODES.map((n) => ({ n, level: "sector" as const })),
  ...GICS_GROUP_NODES.map((n) => ({ n, level: "industry group" as const })),
  ...GICS_INDUSTRY_NODES.map((n) => ({ n, level: "industry" as const })),
  ...GICS_SUB_INDUSTRY_NODES.map((n) => ({ n, level: "sub-industry" as const })),
]
  .filter(({ n }) => n.fund)
  .map(({ n, level }) => ({ fund: n.fund!, name: n.name, level, code: n.code }));

/** The 74 industry names, in code order. */
export const GICS_INDUSTRIES: readonly string[] = GICS_INDUSTRY_NODES.map((n) => n.name);

/** The 74 industries under their sector, for a list grouped by sector. */
export const GICS_INDUSTRIES_BY_SECTOR: Record<GicsSector, readonly string[]> = Object.fromEntries(
  GICS_SECTOR_NODES.map((s) => [s.name, GICS_INDUSTRY_NODES.filter((i) => i.code.startsWith(s.code)).map((i) => i.name)]),
) as unknown as Record<GicsSector, readonly string[]>;

/** The 163 sub-industry names (each is unique), in code order. An agent names one in words; the save matches it (gicsSubIndustryNamed). */
export const GICS_SUB_INDUSTRY_NAMES = GICS_SUB_INDUSTRY_NODES.map((n) => n.name) as [string, ...string[]];

/** A name as matched: any case, "&" read as "and", every space and punctuation mark dropped. */
const nameKey = (s: string): string => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "");
const BY_KEY = new Map(GICS_SUB_INDUSTRY_NODES.map((n) => [nameKey(n.name), n]));

/** The sub-industry a name means, as S&P and MSCI write it, matched in any case and punctuation; null for none (expert review F2-4). */
export function gicsSubIndustryNamed(name: string | null | undefined): string | null {
  return name ? (BY_KEY.get(nameKey(name))?.name ?? null) : null;
}

/** The code of a sub-industry by its name, matched as gicsSubIndustryNamed matches it; null for a name not on the list. */
export function gicsCodeOfName(name: string | null | undefined): GicsSubIndustryCode | null {
  const n = name ? BY_KEY.get(nameKey(name)) : undefined;
  return n ? (n.code as GicsSubIndustryCode) : null;
}

/** An industry group or an industry by its name, matched as gicsSubIndustryNamed matches it; null for a name not on that level's list. */
export function gicsNodeNamed(level: "industry group" | "industry", name: string | null | undefined): GicsNode | null {
  if (!name) return null;
  const key = nameKey(name);
  return (level === "industry group" ? GICS_GROUP_NODES : GICS_INDUSTRY_NODES).find((n) => nameKey(n.name) === key) ?? null;
}

/** Every industry group, with its industries, under its sector, one line per sector: what a screen's refusal gives when a name didn't match. */
export function gicsGroupsAndIndustriesBySectorText(): string {
  return GICS_SECTOR_NODES.map(
    (s) =>
      `${s.name}: ${GICS_GROUP_NODES.filter((g) => g.code.startsWith(s.code))
        .map((g) => `${g.name} (${GICS_INDUSTRY_NODES.filter((i) => i.code.startsWith(g.code)).map((i) => i.name).join("; ")})`)
        .join("; ")}.`,
  ).join("\n");
}

/** Every sub-industry name under its sector, one line per sector: what a refusal gives when no name matched (expert review F2-4, the second read). */
export function gicsSubIndustriesBySectorText(): string {
  return GICS_SECTOR_NODES.map((s) => `${s.name}: ${GICS_SUB_INDUSTRY_NODES.filter((n) => n.code.startsWith(s.code)).map((n) => n.name).join("; ")}.`).join("\n");
}

/** Letter pairs of a name's key, for how alike two names are. */
function pairs(s: string): string[] {
  const k = nameKey(s);
  return Array.from({ length: Math.max(0, k.length - 1) }, (_, i) => k.slice(i, i + 2));
}

/** The sub-industries whose names are spelled most like `name` (shared letter pairs), the closest first. By spelling only: a name GICS retired ("Railroads") may share none with the right one. */
export function closestGicsSubIndustries(name: string, n = 3): string[] {
  const mine = pairs(name);
  const score = (other: string) => {
    const theirs = pairs(other);
    const left = [...theirs];
    let shared = 0;
    for (const p of mine) {
      const i = left.indexOf(p);
      if (i >= 0) {
        shared++;
        left.splice(i, 1);
      }
    }
    return (2 * shared) / (mine.length + theirs.length || 1);
  };
  return GICS_SUB_INDUSTRY_NAMES.map((s) => [s, score(s)] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([s]) => s);
}
