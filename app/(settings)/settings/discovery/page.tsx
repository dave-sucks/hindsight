import { redirect } from "next/navigation";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { SettingsPageHeader, SettingsSection } from "@/components/settings/SettingsSection";
import { DiscoveryAgentForm } from "@/components/settings/DiscoveryAgentForm";
import { DISCOVERY_AGENTS } from "@/lib/agent/discovery/agents";
import { discoverySettings } from "@/lib/agent/discovery/settings";
import { whenItRuns } from "@/lib/agent/engine/schedule";

/**
 * /settings/discovery — the discovery agents (expert review 5.9-9): each
 * one's switch (Off, Trial, On), the most stocks a run may send, and the
 * analysts it feeds. The agents are the schedule's per-"feeds" lines
 * (lib/agent/discovery/agents.ts); the settings are the owner's
 * (lib/agent/discovery/settings.ts).
 */
export default async function DiscoverySettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");

  const accountId = await getAccountId(user.id);
  if (!accountId) redirect("/settings");

  const role = await getUserRole(user.id, accountId);
  if (!role) redirect("/settings");
  const isOwner = role === "OWNER";

  const [settings, analysts] = await Promise.all([
    discoverySettings(accountId, DISCOVERY_AGENTS.map((r) => r.id)),
    prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true, enabled: true }, orderBy: { createdAt: "asc" } }),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-6">
      <SettingsPageHeader
        title="Discovery"
        description={
          isOwner
            ? "Agents that find new stocks for your analysts and send the best to research. Each starts Off."
            : "Agents that find new stocks for your analysts. Only the account owner can change these settings."
        }
      />

      {DISCOVERY_AGENTS.length === 0 ? (
        <p className="text-sm text-muted-foreground">No discovery agents yet.</p>
      ) : (
        DISCOVERY_AGENTS.map((r) => (
          <SettingsSection key={r.id} title={r.name} description={`${r.does} ${whenItRuns(r)}`}>
            <DiscoveryAgentForm agent={r.id} name={r.name} initial={settings[r.id]} analysts={analysts} canEdit={isOwner} />
          </SettingsSection>
        ))
      )}
    </div>
  );
}
