/** Connecting an outside app: who may, what is saved and in what order, and that Disconnect ends it. */
let mockUser: { id: string } | null;
let mockRole: string | null;
const mockEvents: string[] = [];
jest.mock("@/lib/auth/session", () => ({ getSessionUser: async () => mockUser }));
jest.mock("@/lib/auth/account", () => ({ getAccountId: async () => "acct_1", getUserRole: async () => mockRole }));
jest.mock("next/cache", () => ({ revalidatePath: () => {} }));

type Row = { id: string; accountId: string; userId: string; clientId: string; clientName: string; environment: string; readOnly: boolean; disconnectedAt: Date | null };
let mockRows: Row[];
type Where = Record<string, unknown> & { userId_clientId?: { userId: string; clientId: string } };
const mockFits = (where: Where) => (r: Row) => Object.entries(where.userId_clientId ?? where).every(([k, v]) => r[k as keyof Row] === v);
jest.mock("@/lib/prisma", () => ({
  prisma: {
    mcpConnection: {
      findUnique: async ({ where }: { where: Where }) => mockRows.find(mockFits(where)) ?? null,
      findFirst: async ({ where }: { where: Where }) => mockRows.find(mockFits(where)) ?? null,
      findMany: async ({ where }: { where: Where }) => mockRows.filter(mockFits(where)),
      upsert: async ({ where, create, update }: { where: Where; create: Row; update: Partial<Row> }) => {
        mockEvents.push("saved");
        const row = mockRows.find(mockFits(where));
        if (row) Object.assign(row, update);
        else mockRows.push({ ...create, id: "conn_new" });
      },
      update: async ({ where, data }: { where: Where; data: Partial<Row> }) => {
        if (data.disconnectedAt) mockEvents.push("ended");
        Object.assign(mockRows.find(mockFits(where))!, data);
      },
      updateMany: async ({ where, data }: { where: Where; data: Partial<Row> }) => {
        const hit = mockRows.filter(mockFits(where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      },
    },
  },
}));

const mockOauth = {
  getAuthorizationDetails: jest.fn(),
  approveAuthorization: jest.fn(),
  denyAuthorization: jest.fn(),
  listGrants: jest.fn(),
  revokeGrant: jest.fn(),
};
let mockClaims: Record<string, unknown> = {};
jest.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { oauth: mockOauth, getClaims: async () => ({ data: { claims: mockClaims }, error: null }) } }) }));

import { readAsked } from "@/lib/mcp/consent";
import { approveApp, denyApp, disconnectApp, saveConnection } from "./mcp-connections.actions";

const BACK = "https://chatgpt.com/callback?code=abc&state=xyz";
const PAPER = { environment: "PAPER" as const, readOnly: true };
const row = (over: Partial<Row> = {}): Row => ({ id: "conn_1", accountId: "acct_1", userId: "user_1", clientId: "app_1", clientName: "ChatGPT", environment: "LIVE", readOnly: true, disconnectedAt: null, ...over });
const who = { userId: "user_1", accountId: "acct_1" };

beforeEach(() => {
  mockUser = { id: "user_1" };
  mockRole = "OWNER";
  mockRows = [];
  mockEvents.length = 0;
  Object.values(mockOauth).forEach((f) => f.mockReset());
  mockOauth.getAuthorizationDetails.mockResolvedValue({ data: { authorization_id: "req_1", redirect_uri: "https://chatgpt.com/callback", client: { id: "app_1", name: "ChatGPT" }, scope: "email" }, error: null });
  mockOauth.approveAuthorization.mockImplementation(async () => (mockEvents.push("approved"), { data: { redirect_url: BACK }, error: null }));
  mockOauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: "https://chatgpt.com/callback?error=access_denied" }, error: null });
  mockOauth.listGrants.mockResolvedValue({ data: [], error: null });
  mockOauth.revokeGrant.mockImplementation(async ({ clientId }: { clientId: string }) => (mockEvents.push(`revoked ${clientId}`), { data: {}, error: null }));
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("Approve", () => {
  it.each(["OWNER", "EDITOR"])("%s: saves the connection, then approves at Supabase", async (role) => {
    mockRole = role;
    expect(await approveApp("req_1", PAPER)).toEqual({ url: BACK });
    expect(mockEvents).toEqual(["saved", "approved"]);
    expect(mockRows).toEqual([expect.objectContaining({ accountId: "acct_1", userId: "user_1", clientId: "app_1", clientName: "ChatGPT", environment: "PAPER", readOnly: true, disconnectedAt: null })]);
  });

  it.each([["a view-only member", { id: "user_1" }, "VIEWER"], ["someone signed out", null, "OWNER"]])("refuses %s, and Supabase is told nothing", async (_who, user, role) => {
    mockUser = user;
    mockRole = role;
    expect(await approveApp("req_1", PAPER)).toEqual({ error: expect.any(String) });
    expect(mockEvents).toEqual([]);
  });

  it("refuses a book that isn't one, and an id that would change the address it calls", async () => {
    expect(await approveApp("req_1", { environment: "BOTH" as never, readOnly: true })).toEqual({ error: "Pick Paper or Live." });
    expect(await approveApp("../user", PAPER)).toEqual({ error: expect.stringContaining("expired") });
    expect(mockOauth.getAuthorizationDetails).not.toHaveBeenCalled();
    expect(mockEvents).toEqual([]);
  });

  it("an approval Supabase doesn't take leaves nothing connected", async () => {
    mockOauth.approveAuthorization.mockResolvedValue({ data: null, error: new Error("expired") });
    expect(await approveApp("req_1", PAPER)).toEqual({ error: expect.stringContaining("expired") });
    expect(mockRows[0].disconnectedAt).toBeInstanceOf(Date);
  });

  it("connects a disconnected app again on the same row", async () => {
    mockRows = [row({ disconnectedAt: new Date() })];
    await approveApp("req_1", PAPER);
    expect(mockRows).toEqual([row({ environment: "PAPER" })]);
  });
});

it("Deny tells Supabase no and saves nothing, for a view-only member too", async () => {
  mockRole = "VIEWER";
  expect(await denyApp("req_1")).toEqual({ url: expect.stringContaining("access_denied") });
  expect(mockRows).toEqual([]);
});

describe("an app Supabase already has a yes for", () => {
  beforeEach(() => {
    mockOauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: BACK }, error: null });
    mockOauth.listGrants.mockResolvedValue({ data: [{ client: { id: "app_1", name: "ChatGPT" }, scopes: [], granted_at: "" }], error: null });
  });

  it("goes straight back when it is still connected", async () => {
    mockRows = [row()];
    expect(await readAsked("req_1", who)).toEqual({ is: "back", url: BACK });
    expect(mockOauth.revokeGrant).not.toHaveBeenCalled();
  });

  it.each([["disconnected here", row({ disconnectedAt: new Date() })], ["connected to another account", row({ accountId: "acct_2" })]])("%s: the old yes is taken back, so the next try asks", async (_what, stale) => {
    mockRows = [stale];
    expect(await readAsked("req_1", who)).toEqual({ is: "restart" });
    expect(mockEvents).toEqual(["revoked app_1"]);
  });
});

it("never sends a member to a script", async () => {
  mockOauth.getAuthorizationDetails.mockResolvedValue({ data: { authorization_id: "req_1", redirect_uri: "javascript:alert(1)", client: { id: "app_1", name: "X" }, scope: "" }, error: null });
  expect(await readAsked("req_1", who)).toEqual({ is: "gone" });
});

describe("Settings → Connections", () => {
  it("changes the book and Read only of an app on this account", async () => {
    mockRows = [row()];
    expect(await saveConnection("conn_1", { environment: "PAPER", readOnly: false })).toEqual({ ok: true });
    expect(mockRows).toEqual([row({ environment: "PAPER", readOnly: false })]);
  });

  it("Disconnect ends access first, then takes the yes back at Supabase", async () => {
    mockRows = [row()];
    expect(await disconnectApp("conn_1")).toEqual({ ok: true });
    expect(mockEvents).toEqual(["ended", "revoked app_1"]);
  });

  it("Disconnect holds when Supabase can't be reached", async () => {
    mockRows = [row()];
    mockOauth.revokeGrant.mockRejectedValue(new Error("down"));
    expect(await disconnectApp("conn_1")).toEqual({ ok: true });
    expect(mockRows[0].disconnectedAt).toBeInstanceOf(Date);
  });

  it("another member's app is ended here, and their yes left for them", async () => {
    mockRows = [row({ userId: "user_2" })];
    expect(await disconnectApp("conn_1")).toEqual({ ok: true });
    expect(mockEvents).toEqual(["ended"]);
  });

  it("refuses another account's app, and a view-only member", async () => {
    mockRows = [row({ accountId: "acct_2" })];
    expect(await saveConnection("conn_1", PAPER)).toMatchObject({ ok: false });
    expect(await disconnectApp("conn_1")).toMatchObject({ ok: false });
    mockRows = [row()];
    mockRole = "VIEWER";
    expect(await saveConnection("conn_1", PAPER)).toMatchObject({ ok: false });
    expect(await disconnectApp("conn_1")).toMatchObject({ ok: false });
    expect(mockRows).toEqual([row()]);
  });
});

it("a token issued to an app is no browser session: in a cookie it opens nothing", async () => {
  const { getSessionUser } = jest.requireActual<typeof import("@/lib/auth/session")>("@/lib/auth/session");
  mockClaims = { sub: "user_1" };
  expect(await getSessionUser()).toMatchObject({ id: "user_1" });
  mockClaims = { sub: "user_1", client_id: "app_1" };
  expect(await getSessionUser()).toBeNull();
});
