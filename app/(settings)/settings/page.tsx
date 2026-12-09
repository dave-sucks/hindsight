import { redirect } from "next/navigation";
import { InfoRow } from "@/components/ui/info-row";
import {
  SettingsPageHeader,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import { ModelPreferenceForm } from "@/components/settings/ModelPreferenceForm";
import { ApprovalTogglesForm } from "@/components/settings/ApprovalTogglesForm";
import { TradeCardSettingsForm } from "@/components/settings/TradeCardSettingsForm";
import { EmailNotificationsForm } from "@/components/settings/EmailNotificationsForm";
import { DesktopAlertsForm } from "@/components/settings/DesktopAlertsForm";
import { getAccountApprovalSettings, getTradeCardSettings } from "@/lib/actions/account-settings.actions";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/session";

export default async function ProfileSettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");

  const accountId = await getAccountId(user.id);
  if (!accountId) redirect("/sign-in");

  const [role, approvalSettings, cardSettings, membership] = await Promise.all([
    getUserRole(user.id, accountId),
    getAccountApprovalSettings(),
    getTradeCardSettings(),
    prisma.accountMembership.findUnique({
      where: { accountId_userId: { accountId, userId: user.id } },
      select: {
        emailTradeProposals: true,
        emailTradeActivity: true,
        emailDailyDigest: true,
      },
    }),
  ]);
  const isOwner = role === "OWNER";
  const displayName = user.user_metadata?.full_name ?? user.email ?? "—";

  return (
    <div className="px-4 sm:px-6 py-6 max-w-3xl mx-auto space-y-8">
      <SettingsPageHeader
        title="Profile"
        description="Your account and trading preferences."
      />

      <SettingsSection title="Account">
        <InfoRow label="Name" value={displayName} border={false} />
        <InfoRow label="Email" value={user.email ?? "—"} border={false} />
      </SettingsSection>

      <SettingsSection title="Agent">
        <ModelPreferenceForm border={false} />
      </SettingsSection>

      <SettingsSection
        title="Trade approvals"
        description={
          isOwner
            ? "Choose which trades need your approval before they are sent: buys and sales the analysts propose, and every automatic sale a trigger makes. Only your own buy and sell buttons skip it. Then two rules every buy follows, whoever places it."
            : "Only the account owner can change these settings."
        }
      >
        <ApprovalTogglesForm initial={approvalSettings} canEdit={isOwner} />
        <TradeCardSettingsForm initial={cardSettings} canEdit={isOwner} />
      </SettingsSection>

      {membership && (
        <SettingsSection
          title="Email notifications"
          description="Which account emails land in your inbox. These are personal — every member manages their own."
        >
          <EmailNotificationsForm userId={user.id} initial={membership} />
        </SettingsSection>
      )}

      <SettingsSection
        title="Desktop alerts"
        description="A Chrome notification when a proposal comes in while Hindsight is open in a tab. Set for this browser only."
      >
        <DesktopAlertsForm />
      </SettingsSection>
    </div>
  );
}
