/**
 * Who signed an outside app in: Supabase, through its OAuth 2.1 server. Only this file and the consent page's calls
 * (consent.ts) know that, so another sign-in server is a change here.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** The one authorization server we name to the apps (RFC 9728): it must equal the `issuer` Supabase publishes. */
export const authServerUrl = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/auth/v1`;

/** The user a token speaks for, and the app it was issued to. */
export interface TokenHolder {
  userId: string;
  clientId: string;
  /** Seconds since 1970. */
  expiresAt: number;
}

let client: SupabaseClient | null = null;
// One client for the life of the server, so Supabase's public keys stay cached between requests.
const supabase = () =>
  (client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }));

/** The token checked against Supabase's public keys. Null for a bad or expired one, and for a browser's own session, which was issued to no app. */
export async function readToken(token: string): Promise<TokenHolder | null> {
  // getClaims throws, not returns, on a token that isn't one at all.
  const claims = await supabase().auth.getClaims(token).then(({ data }) => data?.claims, () => null);
  const clientId = claims?.client_id;
  if (!claims?.sub || typeof clientId !== "string" || !clientId) return null;
  return { userId: claims.sub, clientId, expiresAt: claims.exp };
}
