/**
 * suggest_change: where a suggestion's button opens. An analyst's asks its editor for the change; a playbook's opens
 * it on Settings → Playbook; a discovery agent's the Agents page; the account's its settings page.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { suggestionLink } from "./suggest-change";
import { suggestionOf } from "@/lib/agent/writeups";

const change = { now: "trade size $5,000", to: "trade size $4,000", why: "Its last six buys lost 2% each." };

describe("suggest_change", () => {
  it("asks an analyst's editor for the change, in the suggestion's own words", () => {
    const link = suggestionLink({ analystId: "a1" }, change);
    expect(link.label).toBe("Ask its editor for it");
    expect(link.href.startsWith("/analysts/a1/edit?message=")).toBe(true);
    expect(decodeURIComponent(link.href.split("message=")[1])).toBe(
      'Change this analyst from "trade size $5,000" to "trade size $4,000". Why: Its last six buys lost 2% each.',
    );
  });

  it("opens a playbook, the Agents page or the account's page where the owner makes the change", () => {
    expect(suggestionLink({ playbookId: "BREAKOUT" }, change)).toEqual({ href: "/settings/playbook?open=BREAKOUT", label: "Open the playbook" });
    expect(suggestionLink({ discovery: true }, change)).toEqual({ href: "/agents?tab=agents", label: "Open the Agents page" });
    expect(suggestionLink({ account: "triggers" }, change)).toEqual({ href: "/settings/triggers", label: "Open Settings → Triggers" });
    expect(suggestionLink({ account: "settings" }, change)).toEqual({ href: "/settings", label: "Open Settings" });
  });

  it("reads a kept suggestion back, and nothing in another shape", () => {
    const kept = { what: "Momentum", ...change, link: { href: "/settings", label: "Open Settings" } };
    expect(suggestionOf(kept)).toEqual(kept);
    expect(suggestionOf({ what: "Momentum" })).toBeNull();
    expect(suggestionOf(null)).toBeNull();
  });
});
