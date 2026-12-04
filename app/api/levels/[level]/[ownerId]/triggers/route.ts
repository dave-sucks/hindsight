/**
 * GET  /api/levels/:level/:ownerId/triggers  — the ladder in force at a level
 * POST /api/levels/:level/:ownerId/triggers  — add a standing rule there
 *
 * `:level` is "account" or "analyst"; `:ownerId` is the accountId or the
 * AgentConfig id. "market" is the account's own triggers on the market
 * (Account.marketTriggers, lib/agent/triggers/market.ts): its `:ownerId` is
 * the accountId, and GET returns them as stored, since no level stacks on them. One route family for both so the trigger UI is a single
 * component pointed at a different base URL — the thesis sheet, the
 * analyst Triggers tab and /settings/triggers all render the same pills
 * from the same shape.
 *
 * GET returns the level's own rungs PLUS everything it inherits, each
 * tagged with `level` + `inherited` — resolved against an empty thesis
 * array, since there's no thesis in scope here. So the account page shows
 * its own rules solid; the analyst page adds the account's rules dashed
 * beneath its own.
 */

import { createClient } from "@/lib/supabase/server";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { isFireMode } from "@/lib/agent/triggers/fire-mode";
import { prisma } from "@/lib/prisma";
import { resolveLadder } from "@/lib/agent/triggers/levels";
import { parseLevelTriggers } from "@/lib/agent/triggers/load-levels";
import {
  addLevelTrigger,
  type WritableLevel,
} from "@/lib/actions/level-triggers";
import { statusForEditError, ThesisEditError } from "@/lib/actions/thesis-edit";
import type { TriggerAction } from "@/lib/agent/triggers/types";
import type { When } from "@/lib/agent/triggers/condition";

/** "account" | "analyst" → the cascade level; "market" → the account's market triggers. Anything else is a 404. */
function parseLevel(raw: string): WritableLevel | null {
  if (raw === "account") return "ACCOUNT";
  if (raw === "analyst") return "ANALYST";
  if (raw === "market") return "MARKET";
  return null;
}

async function authorize(level: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: new Response("Unauthorized", { status: 401 }) };

  const accountId = await getAccountId(user.id);
  if (!accountId) return { error: new Response("No account", { status: 403 }) };

  const parsed = parseLevel(level);
  if (!parsed) return { error: new Response("Unknown level", { status: 404 }) };

  return { user, accountId, level: parsed };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ level: string; ownerId: string }> },
) {
  const { level, ownerId } = await params;
  const auth = await authorize(level);
  if (auth.error) return auth.error;
  const { accountId } = auth;

  const role = await getUserRole(auth.user.id, accountId);
  // The account's market triggers: its own, as stored. No stock or level inherits them.
  if (auth.level === "MARKET") {
    if (ownerId !== accountId) return new Response("Forbidden", { status: 403 });
    const row = await prisma.account.findUnique({ where: { id: accountId }, select: { name: true, marketTriggers: true } });
    if (!row) return new Response("Not found", { status: 404 });
    return Response.json({ level: auth.level, ownerId, ownerLabel: row.name, canEdit: role !== "VIEWER", triggers: parseLevelTriggers(row.marketTriggers, `market account=${accountId}`) });
  }

  // Both levels resolve the same way; they differ only in which stored
  // arrays sit above them.
  let own: unknown = [];
  let accountRungs: unknown = [];
  let ownerLabel = "";

  if (auth.level === "ACCOUNT") {
    if (ownerId !== accountId) return new Response("Forbidden", { status: 403 });
    const row = await prisma.account.findUnique({
      where: { id: accountId },
      select: { name: true, triggers: true },
    });
    if (!row) return new Response("Not found", { status: 404 });
    own = row.triggers;
    ownerLabel = row.name;
  } else {
    const analyst = await prisma.agentConfig.findUnique({
      where: { id: ownerId },
      select: { name: true, accountId: true, triggers: true },
    });
    if (!analyst) return new Response("Not found", { status: 404 });
    if (analyst.accountId !== accountId) {
      return new Response("Forbidden", { status: 403 });
    }
    own = analyst.triggers;
    ownerLabel = analyst.name;
    const acct = await prisma.account.findUnique({
      where: { id: accountId },
      select: { triggers: true },
    });
    accountRungs = acct?.triggers ?? [];
  }

  // No thesis in scope, so the thesis level is empty and the level being
  // viewed occupies the top slot.
  const resolved = resolveLadder({
    thesis: [],
    analyst:
      auth.level === "ANALYST" ? parseLevelTriggers(own, `analyst=${ownerId}`) : [],
    account:
      auth.level === "ACCOUNT"
        ? parseLevelTriggers(own, `account=${ownerId}`)
        : parseLevelTriggers(accountRungs, `account=${accountId}`),
    // Own rungs solid + editable; everything below dashed + read-only.
    // Without this every level renders its OWN rules as inherited and the
    // page can't edit the thing it exists to edit.
    viewLevel: auth.level,
  });

  // Whether THIS caller may write here. Returned by the server rather
  // than passed in by each surface: the analyst Triggers tab has no role
  // in scope and was rendering edit controls to a VIEWER that the write
  // routes then refused.
  return Response.json({
    level: auth.level,
    ownerId,
    ownerLabel,
    canEdit: role !== "VIEWER",
    triggers: resolved,
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ level: string; ownerId: string }> },
) {
  const { level, ownerId } = await params;
  const auth = await authorize(level);
  if (auth.error) return auth.error;
  const { user, accountId } = auth;

  const role = await getUserRole(user.id, accountId);
  if (role === "VIEWER") return new Response("Forbidden", { status: 403 });

  let body: {
    action?: unknown;
    predicate?: unknown;
    fireMode?: unknown;
    trimPct?: unknown;
    rationale?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return new Response("Invalid JSON body", { status: 400 });
  }
  if (typeof body.action !== "string" || typeof body.predicate !== "object" || !body.predicate) {
    return new Response("Body must include `action` and `predicate`.", { status: 400 });
  }
  if (body.fireMode != null && !isFireMode(body.fireMode)) return new Response('`fireMode` must be "DO_IT", "ASK_NOW" or "NEXT_MORNING".', { status: 400 });

  try {
    const created = await addLevelTrigger(
      auth.level,
      ownerId,
      {
        action: body.action as TriggerAction,
        predicate: body.predicate as When,
        fireMode: isFireMode(body.fireMode) ? body.fireMode : undefined,
        trimPct: typeof body.trimPct === "number" ? body.trimPct : undefined,
        rationale: typeof body.rationale === "string" ? body.rationale : undefined,
      },
      { accountId, actorUserId: user.id },
    );
    return Response.json({ ok: true, trigger: created });
  } catch (err) {
    if (err instanceof ThesisEditError) {
      return Response.json(
        { error: err.message, code: err.code },
        { status: statusForEditError(err.code) },
      );
    }
    console.error(`[level-trigger-add] ${level}/${ownerId}:`, err);
    return new Response("Internal error", { status: 500 });
  }
}
