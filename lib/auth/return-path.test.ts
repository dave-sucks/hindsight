/** After sign-in, only a page of ours may be followed: the helper every step shares, and the callback that does the sending. */
jest.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
jest.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { exchangeCodeForSession: async () => ({ data: { user: { id: "u1", email: "a@example.com" } }, error: null }) } }),
}));
jest.mock("@/lib/agent/triggers/seed-account", () => ({ seedAccountTriggers: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: { user: { upsert: async () => ({}) }, accountMembership: { findFirst: async () => ({ id: "m1" }) }, accountInvite: { findFirst: async () => null } },
}));

import { GET } from "@/app/auth/callback/route";
import { returnPath } from "./return-path";

const SITE = "https://hindsight.test";
const CONSENT = "/oauth/consent?authorization_id=abc-123";
const INVITE = "/api/settings/team/accept?token=t%2B1&x=2#top";

it.each([
  [CONSENT, CONSENT],
  [INVITE, INVITE],
  ["/", "/"],
  [null, "/"],
  ["", "/"],
  ["//evil.example", "/"],
  ["/\\evil.example", "/"],
  ["/\t/evil.example", "/"],
  ["/.//evil.example", "/"],
  ["@evil.example", "/"],
  [".evil.example", "/"],
  ["https://evil.example/x", "/"],
  ["javascript:alert(1)", "/"],
])("%j goes to %s", async (next, to) => {
  expect(returnPath(next)).toBe(to);
  const asked = new URL("/auth/callback?code=c", SITE);
  if (next !== null) asked.searchParams.set("next", next);
  expect((await GET(new Request(asked))).headers.get("location")).toBe(`${SITE}${to}`);
});
