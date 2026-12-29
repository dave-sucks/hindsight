/** A connected app's day on the runs page: its name, that it is listed there and not among our chats, and that it takes no messages. */
jest.mock("server-only", () => ({}), { virtual: true });
const mockWheres: Record<string, unknown>[] = [];
jest.mock("@/lib/prisma", () => ({ prisma: { researchRun: { findMany: async (a: { where: Record<string, unknown> }) => (mockWheres.push(a.where), []), findFirst: async (a: { where: Record<string, unknown> }) => (mockWheres.push(a.where), null) } } }));
jest.mock("@/lib/auth/session", () => ({ getSessionUser: async () => ({ id: "user_1" }) }));
jest.mock("@/lib/auth/account", () => ({ getAccountId: async () => "acct_1", getUserRole: async () => "OWNER" }));

import { fetchRunCardRuns } from "@/lib/actions/run-cards";
import { listRecentChats, loadChatThread } from "@/lib/actions/chat.actions";
import { buildActionSegments, buildRunSummary } from "@/lib/run-summary";
import { APP_RUNS, appRunId, appRunName, isAppRun, takesNoMessages } from "./app-run";

const id = appRunId({ connectionId: "conn_1", accountId: "acct_1", environment: "LIVE" }, new Date("2026-12-29T04:30:00Z"));

it("is named by the app and its New York day", () => {
  expect(appRunName({ id, parameters: { app: "ChatGPT" } })).toBe("ChatGPT · Dec 28");
  expect(appRunName({ id, parameters: null })).toBe("A connected app · Dec 28");
  expect(appRunName({ id: "cmwnk6nh1000j08jj98pjtptw", parameters: { app: "ChatGPT" } })).toBeNull();
});

it("takes no messages, where the owner's own chat does", () => {
  expect(takesNoMessages({ id, mode: "PRINCIPAL_CHAT" })).toBe(true);
  expect(takesNoMessages({ id: "cmwnk6nh1000j08jj98pjtptw", mode: "PRINCIPAL_CHAT" })).toBe(false);
  expect(takesNoMessages({ id: "cmwnk6nh1000j08jj98pjtptw", mode: "PORTFOLIO_DIGEST" })).toBe(true);
});

it("the filter every list uses picks out the same runs", () => {
  expect(isAppRun(id)).toBe(true);
  expect(id.startsWith(APP_RUNS.id.startsWith)).toBe(true);
});

it("shows with the runs, not among our chats", async () => {
  await fetchRunCardRuns({ accountId: "acct_1" });
  expect(mockWheres.at(-1)).toMatchObject({ OR: [{ mode: { not: "PRINCIPAL_CHAT" } }, APP_RUNS] });
  await listRecentChats({ userId: "user_1", accountId: "acct_1" });
  expect(mockWheres.at(-1)).toMatchObject({ mode: "PRINCIPAL_CHAT", NOT: APP_RUNS });
  await loadChatThread(id, "user_1");
  expect(mockWheres.at(-1)).toMatchObject({ NOT: APP_RUNS });
});

it("a day that only read says nothing under its name, not that it had no theses to walk", () => {
  expect(buildActionSegments(buildRunSummary({ status: "COMPLETE", mode: "PRINCIPAL_CHAT", theses: [], decisions: [], managementActions: [] }))).toEqual([]);
});
