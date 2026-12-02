/**
 * co-fire.ts — the fires on one stock in one check are one run (2026-12-01).
 *
 * Every fire a run answers (Send to Agent) on one thesis in one pass becomes
 * ONE event: the fire that moves the most money leads (a sale, a trim, an
 * add, a buy, then a review), and the others ride along as `coFired`, each
 * still with its own audit row and listed in the run's first message. NVDA
 * 2026-11-18 09:30: two report triggers fired in the same minute and started
 * two runs; one backed the sale waiting for the owner and the other said
 * hold. Before that, only a sale with a trim, or two buys, folded (DAV-254:
 * MU 2026-09-14, the $969 stop and the 8% trail in the same minute).
 *
 * An Auto fire makes its own trade with no agent deciding, so it is its own
 * event, sent before the run's: Auto fires asking the same question still
 * fold, so twin sales make one sale (SMMT 2026-09-15). The run on the stock
 * comes after (tactical-run.ts runs one stock at a time) and sees the
 * trade's card.
 */

export interface CoFired {
  triggerId: string;
  /** The fire in words, for the kickoff and the audit row. */
  sentence: string;
  /** What it asks for: the run's trade answers only the co-fires on its side. */
  action?: string;
}

interface Foldable {
  thesisId: string;
  triggerId: string;
  action: string;
  /** The trigger in words ("Sell if below $969"). */
  sentence: string;
  /** On fire Auto: the trade is made with no agent deciding. */
  auto?: boolean;
  firedContext?: string | null;
  coFired?: CoFired[];
}

/** Which question an Auto fire asks; Auto fires asking the same one on one thesis fold. */
const QUESTION: Readonly<Record<string, string>> = { EXIT: "sell", TRIM: "sell", ENTER: "buy", ADD: "buy" };

/** Which fire leads a stock's run: the one that moves the most money. */
const LEAD: Readonly<Record<string, number>> = { EXIT: 0, TRIM: 1, ADD: 2, ENTER: 3 };
const rank = (action: string) => LEAD[action] ?? 9;

export function collapseFires<T extends Foldable>(events: T[]): T[] {
  const groups = new Map<string, T[]>();
  const order: string[] = [];
  for (const e of events) {
    const key = e.auto ? `${e.thesisId}:auto:${QUESTION[e.action] ?? e.triggerId}` : `${e.thesisId}:run`;
    if (!groups.has(key)) {
      groups.set(key, []);
      order.push(key);
    }
    groups.get(key)!.push(e);
  }
  const folded = order.map((key) => {
    const [lead, ...rest] = [...groups.get(key)!].sort((a, b) => rank(a.action) - rank(b.action));
    return rest.length
      ? { ...lead, coFired: [...(lead.coFired ?? []), ...rest.map((e) => ({ triggerId: e.triggerId, sentence: e.sentence, action: e.action }))] }
      : lead;
  });
  // An Auto trade is made before the run on its stock, so the run sees its card.
  return [...folded.filter((e) => e.auto), ...folded.filter((e) => !e.auto)];
}
