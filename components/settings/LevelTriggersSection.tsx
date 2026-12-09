"use client";

/**
 * LevelTriggersSection — the standing trigger ladder at the ACCOUNT or
 * ANALYST level.
 *
 * Deliberately NOT a new trigger UI. It renders the exact pills, popovers and
 * Add trigger dialog the thesis sheet uses, pointed at `/api/levels/:level/:ownerId/triggers`
 * instead of the thesis routes, so a rule looks and edits the same wherever it
 * lives.
 *
 * What differs from the thesis view, and why:
 *   • No typed price. An absolute dollar level is meaningless applied across
 *     every stock (the dialog says so, and `addLevelTrigger` refuses it); a
 *     price variable such as the 200-day average is fine.
 *   • `held` is forced true. There is no position in scope; "every holding
 *     trails 6%" is the most valuable thing a standing rule can say.
 */

import { useCallback, useEffect, useState } from "react";
import { TriggerGroups } from "@/components/agent/sheets/ThesisTriggersSection";
import { AddTrigger } from "@/components/agent/triggers/TriggerDialog";
import type { Trigger } from "@/lib/types/thesis-sheet";

interface LevelTriggersResponse {
  level: "ACCOUNT" | "ANALYST";
  ownerId: string;
  ownerLabel: string;
  /** Server-computed from the caller's role — see the GET route. */
  canEdit: boolean;
  triggers: Trigger[];
}

export function LevelTriggersSection({
  level,
  ownerId,
}: {
  level: "account" | "analyst";
  /** accountId for the account level; the AgentConfig id for an analyst. */
  ownerId: string;
}) {
  const [data, setData] = useState<LevelTriggersResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endpointBase = `/api/levels/${level}/${ownerId}/triggers`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(endpointBase);
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
      setData((await res.json()) as LevelTriggersResponse);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [endpointBase]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <p className="text-xs text-muted-foreground">
        Couldn&apos;t load triggers: {error}
      </p>
    );
  }
  if (!data) {
    return <p className="text-xs text-muted-foreground">Loading triggers…</p>;
  }

  const editable = data.canEdit;
  const own = data.triggers.filter((t) => !t.inherited);

  // Only this level's own rules render. The analyst tab's inherited rules
  // are the account's, edited one screen up; the account is the bottom of
  // the cascade and inherits nothing.
  const groupProps = {
    direction: null,
    held: true,
    level: level === "account" ? "ACCOUNT" : "ANALYST",
    endpointBase,
    onChanged: () => void load(),
  } as const;

  return (
    <div className="space-y-2">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {level === "account" ? "Set on this account" : "Set on this analyst"}
      </span>
      {own.length > 0 ? (
        <TriggerGroups {...groupProps} triggers={own} editable={editable} />
      ) : (
        <p className="text-xs text-muted-foreground">
          {level === "account"
            ? "No account rules. Nothing standing applies to your holdings — add a rule to protect every position."
            : "No rules for this analyst yet. Its theses run on the account rules — see Settings → Triggers."}
        </p>
      )}
      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <AddTrigger
            level={level === "account" ? "ACCOUNT" : "ANALYST"}
            held
            endpointBase={endpointBase}
            onChanged={() => void load()}
          />
        </div>
      ) : null}
    </div>
  );
}
