"use server";

/**
 * activity.actions.ts — a page of the book's Activity for the Runs page's
 * Activity tab: the signed-in user's account, on the book the app is set to,
 * at or before `before` (lib/thesis/account-activity.server.ts). Read-only.
 */
import { createClient } from "@/lib/supabase/server";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { loadActivityPage } from "@/lib/thesis/account-activity.server";
import { ACTIVITY_FILTERS, type ActivityFilter, type ActivityPage } from "@/lib/thesis/account-activity";

export async function getActivityPage(args: { before?: string | null; filter?: ActivityFilter }): Promise<ActivityPage> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in to see Activity.");
  const accountId = await getAccountId(user.id);
  if (!accountId) throw new Error("No account for this user.");
  const before = args.before ? new Date(args.before) : null;
  if (before && Number.isNaN(before.getTime())) throw new Error("Bad cursor.");
  const filter = args.filter && ACTIVITY_FILTERS.includes(args.filter) ? args.filter : "all";
  return loadActivityPage({ accountId, environment: await getCurrentEnvironment() }, { before, filter });
}
