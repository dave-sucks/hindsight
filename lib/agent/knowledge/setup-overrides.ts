/**
 * setup-overrides.ts — the playbook's sell-distance number as a setting
 * (DAV-273). An account carries per-setup overrides of the closest sale (in
 * ATR), laid over the playbook's floor trigger, and every reader of the catalog applies them through
 * getSetup(id, overrides). The widest stop is the analyst's, never the
 * playbook's (expert review 1.12-6): one stored before that is ignored. The chase limit, the partial, the time
 * limit and the beat-and-fade review are trigger templates now
 * (./playbooks). An empty override map is the playbook as written.
 *
 * Pure: the shape, the validation, and the merge. The loader is in
 * ./load-setup-overrides (prisma).
 */

import { z } from "zod";
import { closestAtrOf, isFloorTemplate, type Setup, type SetupId } from "./setups";

// Not strict: a widest stop an account saved before 1.12-6 is dropped on read, not a reason to lose its other numbers.
export const setupOverrideSchema = z.object({
  /** A stop closer than this many ATR is inside the noise. */
  minAtr: z.number().min(0).max(5).optional(),
});

export type SetupOverride = z.infer<typeof setupOverrideSchema>;
export type SetupOverrides = Partial<Record<SetupId, SetupOverride>>;

export const setupOverridesSchema = z.record(z.string(), setupOverrideSchema);

/** Parse a stored map, dropping anything malformed, and any row left with no number, rather than failing a read. */
export function parseSetupOverrides(raw: unknown): SetupOverrides {
  const out: SetupOverrides = {};
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const one = setupOverrideSchema.safeParse(v);
      if (one.success && Object.keys(one.data).length > 0) out[k as SetupId] = one.data;
    }
  }
  return out;
}

/** The setup with an account's numbers laid over the playbook's: the closest distance rides on its floor trigger. */
export function applySetupOverride(setup: Setup, o: SetupOverride | undefined): Setup {
  if (o?.minAtr == null) return setup;
  const minAtr = o.minAtr;
  return { ...setup, triggers: setup.triggers.map((t) => (isFloorTemplate(t) && t.floor ? { ...t, floor: { ...t.floor, closestAtr: minAtr } } : t)) };
}

/** The numbers a setup exposes as settings, read back off a (possibly overridden) setup. */
export function setupNumbers(s: Setup): Required<SetupOverride> {
  return { minAtr: closestAtrOf(s) };
}
