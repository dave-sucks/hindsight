/**
 * classify: a small model picks each stock's GICS sub-industry from the
 * closed list of 163, with the company's name, Finnhub's word and the SEC's
 * industry code (SIC) as hints, and for an S&P 500 name the sector of the
 * SPDR fund that holds it. Used by the one-off backfill
 * (`scripts/backfill-gics.ts`) and the quarterly sweep for stocks still
 * empty (expert review 1.14-8). The pick is from the published list, one
 * answer per company, so anyone can check it against the company's index
 * listing; nothing is written here.
 */
import { generateObject } from "ai";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";
import {
  GICS_SUB_INDUSTRY_CODES,
  GICS_SUB_INDUSTRY_NODES,
  gicsPlace,
  type GicsSubIndustryCode,
} from "@/lib/universe/gics";
import { normalizeSector, normalizeIndustry, parentSectorOf } from "@/lib/universe/canonical";

/**
 * The model that picks, and a second one whose different pick flags the
 * stock for a reader. On a 32-stock sample (Dec 5) gpt-4.1-mini got 5 wrong
 * (MSFT, PANW, IOT, CPA, AAON); gpt-5.4 and gpt-4.1 each got most right and
 * disagreed on the hard ones.
 */
export const CLASSIFY_MODEL = "gpt-5.4";
export const SECOND_OPINION_MODEL = "gpt-4.1";

export interface ClassifyInput {
  ticker: string;
  companyName: string;
  /** Finnhub's one word for the company ("Semiconductors", "Technology"). */
  finnhubIndustry?: string | null;
  /** The SEC's industry code and its words ("3674 Semiconductors & Related Devices"). */
  sic?: string | null;
  /** For an S&P 500 name: the sector of the SPDR fund that holds it. */
  spdrSector?: string | null;
}

export interface ClassifyPick {
  ticker: string;
  code: GicsSubIndustryCode;
  confidence: "sure" | "likely" | "unsure";
}

/** The 163 as the model reads them: one line each, code then the four levels. */
export function subIndustryList(): string {
  return GICS_SUB_INDUSTRY_NODES.map((n) => {
    const p = gicsPlace(n.code)!;
    return `${n.code} ${p.sector.name} > ${p.industry.name} > ${p.subIndustry.name}`;
  }).join("\n");
}

const SYSTEM = `You classify US-listed companies in GICS, the industry list S&P and MSCI publish (as revised in March 2023). For each company, pick the one sub-industry S&P assigns it: the code from the list, by the company's main business today, the way its S&P or MSCI index listing has it. The hints are other vendors' labels and are often loose or out of date: use them to know which company it is, not as the answer. Say "sure" when you know the company's GICS listing, "likely" when you are judging from its business, "unsure" when you don't know the company.`;

/** Picks for up to about 25 companies in one call; a company the model skips is left out. */
export async function classifyBatch(batch: ClassifyInput[], model = CLASSIFY_MODEL): Promise<ClassifyPick[]> {
  if (batch.length === 0) return [];
  const lines = batch.map((s) => {
    const hints = [
      s.finnhubIndustry ? `Finnhub: ${s.finnhubIndustry}` : null,
      s.sic ? `SEC SIC: ${s.sic}` : null,
      s.spdrSector ? `held by the ${s.spdrSector} sector fund` : null,
    ].filter(Boolean);
    return `${s.ticker}: ${s.companyName}${hints.length ? ` (${hints.join("; ")})` : ""}`;
  });
  const { object } = await generateObject({
    model: openai(model),
    ...(model.startsWith("gpt-5") ? {} : { temperature: 0 }),
    system: SYSTEM,
    schema: z.object({
      picks: z.array(
        z.object({
          ticker: z.string(),
          code: z.enum(GICS_SUB_INDUSTRY_CODES),
          confidence: z.enum(["sure", "likely", "unsure"]),
        }),
      ),
    }),
    prompt: `The GICS sub-industries:\n${subIndustryList()}\n\nThe companies:\n${lines.join("\n")}\n\nOne pick per company, every company listed.`,
  });
  const asked = new Set(batch.map((b) => b.ticker));
  return object.picks
    .map((p) => ({ ...p, ticker: p.ticker.toUpperCase().replace(/^\$/, "") }))
    .filter((p) => asked.has(p.ticker));
}

/** The sector Finnhub's word reads as, through the alias tables; null when it maps to none. */
export function finnhubSector(word: string | null | undefined): string | null {
  if (!word) return null;
  return normalizeSector(word) ?? (normalizeIndustry(word) ? parentSectorOf(normalizeIndustry(word)!) : null);
}
