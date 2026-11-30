/**
 * Read-side helpers for a thesis's written parts: the bull and bear cases
 * (stored as `{ bullets: [{ text, citation }] }`) as plain lines, and the
 * opinion's summary where a place shows one paragraph of the view (the
 * emails, the proposals list, the watchlist, the cards). The old research
 * summary (`snapshot`) is retired and read by nothing here.
 *
 * Every helper tolerates `null`, `undefined`, the wrong-shape JSONB
 * (legacy / fabricated data), and arrays of bullets where individual
 * bullets are malformed. Returns the empty string or empty array on any
 * unparseable input — no throws.
 */

import { firstParagraph } from "@/lib/thesis/clean-text";

type Unknown = unknown;

function isObject(v: Unknown): v is Record<string, unknown> {
  return v != null && typeof v === "object" && !Array.isArray(v);
}

/** Extract the bullet text array from a `{ bullets: [{ text, citation }] }` section. */
export function getSectionBullets(section: Unknown): string[] {
  if (!isObject(section)) return [];
  const bullets = section["bullets"];
  if (!Array.isArray(bullets)) return [];
  const out: string[] = [];
  for (const b of bullets) {
    if (isObject(b) && typeof b["text"] === "string" && b["text"].length > 0) {
      out.push(b["text"]);
    }
  }
  return out;
}

/**
 * The stock's view in one paragraph: the opinion's summary (its first
 * paragraph), else the belief. It replaced the old research summary
 * (`snapshot`, retired with the thesis fields of 2026-11-24), which no
 * agent or page reads any more.
 */
export function opinionSummary(t: { outlookReason: string | null; coreBelief: string | null }): string {
  return firstParagraph(t.outlookReason) ?? t.coreBelief ?? "";
}

/**
 * Convenience: returns the bull case bullets as a plain string[] (legacy
 * `thesisBullets` equivalent).
 */
export function getThesisBullCaseBullets(t: { bullCase?: Unknown }): string[] {
  return getSectionBullets(t.bullCase);
}

/**
 * Convenience: returns the bear case bullets as a plain string[] (legacy
 * `riskFlags` equivalent).
 */
export function getThesisBearCaseBullets(t: { bearCase?: Unknown }): string[] {
  return getSectionBullets(t.bearCase);
}

