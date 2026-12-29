"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { editorOrWhy } from "@/lib/auth/editor";
import { getSessionUser } from "@/lib/auth/session";
import type { AlpacaEnvironment } from "@/lib/actions/api-keys.actions";
import { answerApp, readAsked, revokeApp } from "@/lib/mcp/consent";

/** What a member chooses for a connected app: the book its tools read, and whether it may only read. */
export interface ConnectionChoices {
  environment: AlpacaEnvironment;
  readOnly: boolean;
}

// An action takes whatever a browser sends: anything but these two is refused.
const isBook = (book: unknown): book is AlpacaEnvironment => book === "PAPER" || book === "LIVE";

const GONE = "This request has expired. Go back to the app and connect again.";

/** The consent page's Approve: the connection is saved, then Supabase is told, so the app's first call finds its row. */
export async function approveApp(authorizationId: string, choices: ConnectionChoices): Promise<{ url: string } | { error: string }> {
  const who = await editorOrWhy();
  if (who.error !== undefined) return { error: who.error };
  if (!isBook(choices.environment)) return { error: "Pick Paper or Live." };
  const { userId, accountId } = who;
  // Which app it is comes from Supabase again, never from the browser.
  const asked = await readAsked(authorizationId, who);
  if (asked.is === "back") return { url: asked.url };
  if (asked.is !== "ask") return { error: GONE };
  const { clientId, clientName } = asked.app;

  const key = { userId_clientId: { userId, clientId } };
  const before = await prisma.mcpConnection.findUnique({ where: key, select: { disconnectedAt: true } });
  const saved = { accountId, clientName, environment: choices.environment, readOnly: choices.readOnly !== false, disconnectedAt: null };
  await prisma.mcpConnection.upsert({ where: key, create: { userId, clientId, ...saved }, update: saved });

  const url = await answerApp(authorizationId, true);
  if (!url) {
    // Supabase didn't take the yes: an app that wasn't connected before isn't now.
    if (!before || before.disconnectedAt) await prisma.mcpConnection.update({ where: key, data: { disconnectedAt: new Date() } });
    return { error: GONE };
  }
  revalidatePath("/settings/connections");
  return { url };
}

/** The consent page's Deny. Anyone signed in may say no. */
export async function denyApp(authorizationId: string): Promise<{ url: string } | { error: string }> {
  if (!(await getSessionUser())) return { error: "Not authenticated" };
  const url = await answerApp(authorizationId, false);
  return url ? { url } : { error: GONE };
}

/** Change a connected app's book or Read only. It holds from the app's next call. */
export async function saveConnection(connectionId: string, choices: ConnectionChoices): Promise<{ ok: true } | { ok: false; error: string }> {
  const who = await editorOrWhy();
  if (who.error !== undefined) return { ok: false, error: who.error };
  if (!isBook(choices.environment)) return { ok: false, error: "Pick Paper or Live." };
  const { count } = await prisma.mcpConnection.updateMany({
    where: { id: connectionId, accountId: who.accountId, disconnectedAt: null },
    data: { environment: choices.environment, readOnly: choices.readOnly !== false },
  });
  if (!count) return { ok: false, error: "This app is no longer connected." };
  revalidatePath("/settings/connections");
  return { ok: true };
}

/** End an app's access. Our own row refuses its next call; Supabase's yes is then taken back when it is this member's to take. */
export async function disconnectApp(connectionId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const who = await editorOrWhy();
  if (who.error !== undefined) return { ok: false, error: who.error };
  const row = await prisma.mcpConnection.findFirst({ where: { id: connectionId, accountId: who.accountId }, select: { id: true, userId: true, clientId: true } });
  if (!row) return { ok: false, error: "This app is no longer connected." };
  await prisma.mcpConnection.update({ where: { id: row.id }, data: { disconnectedAt: new Date() } });
  // Left standing, it is taken back the next time the app asks (readAsked).
  if (row.userId === who.userId) await revokeApp(row.clientId).catch((err) => console.error("[mcp] revoke at Supabase failed", err));
  revalidatePath("/settings/connections");
  return { ok: true };
}
