/**
 * An app asking to be let in, as Supabase's OAuth server holds it: what is asked, the member's answer, and taking an
 * answer back. Every call is made as the signed-in member, whose session Supabase checks.
 */
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

export interface AppAsking {
  authorizationId: string;
  clientId: string;
  clientName: string;
  /** Where the member is sent back to. Any app can register under any name, so this is what tells a real one. */
  sendsBackTo: string;
}

/** `ask`: waiting for an answer. `back`: approved before and still connected, go straight back to the app. `restart`: approved before and since disconnected. `gone`: expired, or never asked. */
export type Asked = { is: "ask"; app: AppAsking } | { is: "back"; url: string } | { is: "restart" } | { is: "gone" };

const oauth = async () => (await createClient()).auth.oauth;

// The id goes into the address of a call to Supabase, and the address back came from the app.
const isId = (id: string) => /^[\w-]+$/.test(id);
const address = (url: string) => {
  const to = URL.parse(url);
  return to && !["javascript:", "data:", "vbscript:"].includes(to.protocol) ? to : null;
};

export async function readAsked(authorizationId: string, who: { userId: string; accountId: string | null }): Promise<Asked> {
  if (!isId(authorizationId)) return { is: "gone" };
  const { data } = await (await oauth()).getAuthorizationDetails(authorizationId);
  if (!data) return { is: "gone" };
  if (!("authorization_id" in data)) return (await revokeDisconnected(who)) || !address(data.redirect_url) ? { is: "restart" } : { is: "back", url: data.redirect_url };
  const back = address(data.redirect_uri);
  if (!back) return { is: "gone" };
  return { is: "ask", app: { authorizationId, clientId: data.client.id, clientName: data.client.name || "An app with no name", sendsBackTo: back.host || back.href } };
}

/**
 * Supabase remembers a yes and answers the next ask itself, without naming the app. For one disconnected here since,
 * that would hand it a token we refuse, over and over; so every yes with no live connection is taken back. True when any was.
 */
async function revokeDisconnected({ userId, accountId }: { userId: string; accountId: string | null }): Promise<boolean> {
  const { data: grants } = await (await oauth()).listGrants();
  const live = await prisma.mcpConnection.findMany({ where: { userId, accountId: accountId ?? "", disconnectedAt: null }, select: { clientId: true } });
  const ids = new Set(live.map((c) => c.clientId));
  const stale = (grants ?? []).filter((g) => !ids.has(g.client.id));
  await Promise.all(stale.map((g) => revokeApp(g.client.id)));
  return stale.length > 0;
}

/** Tell Supabase yes or no. The address that sends the member back to the app, or null when it didn't take. */
export async function answerApp(authorizationId: string, yes: boolean): Promise<string | null> {
  if (!isId(authorizationId)) return null;
  const server = await oauth();
  const { data } = yes ? await server.approveAuthorization(authorizationId, { skipBrowserRedirect: true }) : await server.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  return data && address(data.redirect_url) ? data.redirect_url : null;
}

/** Take back the signed-in member's yes to an app: Supabase ends its sessions and asks again next time. */
export async function revokeApp(clientId: string): Promise<void> {
  await (await oauth()).revokeGrant({ clientId });
}
