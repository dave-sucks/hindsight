import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** The signed-in person, as the session cookie's token says. */
export interface SessionUser {
  id: string;
  email?: string;
  user_metadata: Record<string, unknown> & { full_name?: string };
}

/**
 * Who is signed in, checked once per request.
 *
 * The token in the session cookie is verified here, against Supabase's
 * public signing key (cached in memory for 10 minutes), so a page costs no
 * call to Supabase's auth server. `auth.getUser()` made one such call every
 * time it was asked, and a page asked up to six times (the layout, each
 * action it renders), some of them one after another.
 *
 * An expired token is refreshed first, as before. A token stays good until
 * it expires (an hour) even if the session is signed out elsewhere: the
 * check Supabase itself recommends for server code.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  // A token issued to an outside app (lib/mcp/) is no browser session: in a cookie it would open the whole app, approvals included.
  if (error || !claims?.sub || claims.client_id) return null;
  return {
    id: claims.sub,
    email: typeof claims.email === "string" && claims.email ? claims.email : undefined,
    user_metadata: (claims.user_metadata ?? {}) as SessionUser["user_metadata"],
  };
});
