/**
 * GET /api/proposals
 *
 * The signed-in user's open proposals in the environment on screen. A route,
 * not a server action, because a tab left open for days keeps asking it
 * across deploys, and a server action's id changes with each one.
 */

import { getSessionUser } from "@/lib/auth/session";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { openProposals } from "@/lib/proposals/open-list";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const environment = await getCurrentEnvironment();
  const proposals = await openProposals(user.id, environment);
  return Response.json({ environment, proposals }, { headers: { "Cache-Control": "no-store" } });
}
