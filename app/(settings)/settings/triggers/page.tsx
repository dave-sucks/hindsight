import { redirect } from "next/navigation";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import {
  SettingsPageHeader,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import { LevelTriggersSection } from "@/components/settings/LevelTriggersSection";
import { AutoStopSetting } from "@/components/settings/AutoStopSetting";
import { AccountSwitchSetting } from "@/components/settings/AccountSwitchSetting";
import { saveAgentsOnlyRaiseStops } from "@/lib/actions/stop-raise.actions";
import { saveHoldingMustCarrySale } from "@/lib/actions/holding-sale.actions";
import { MarketTriggersSetting } from "@/components/settings/MarketTriggersSetting";
import { prisma } from "@/lib/prisma";
import { parseLevelTriggers } from "@/lib/agent/triggers/load-levels";
import { getSessionUser } from "@/lib/auth/session";

/**
 * /settings/triggers — the ACCOUNT level of the trigger cascade, the
 * bottom of it. The built-in rules are seeded here as ordinary editable
 * rules; the pills are the same ones the thesis sheet renders.
 */
export default async function TriggerSettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");

  const accountId = await getAccountId(user.id);
  if (!accountId) redirect("/settings");

  const role = await getUserRole(user.id, accountId);
  if (!role) redirect("/settings");

  // The account's own triggers, on the market (lib/agent/triggers/market.ts).
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { marketTriggers: true, agentsOnlyRaiseStops: true, holdingMustCarrySale: true } });
  const canEdit = role === "OWNER" || role === "EDITOR";
  const marketTriggers = parseLevelTriggers(account?.marketTriggers, `market account=${accountId}`);

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-6">
      <SettingsPageHeader
        title="Triggers"
        description="Standing rules for every analyst on this account. A rung set here applies to every thesis unless an analyst or a specific thesis overrides it."
      />

      <SettingsSection
        title="Stop when buying"
        description="A new holding gets a stop this far under its buy price, or on the chart line its playbook names when that is closer. It is also the widest stop: no agent sets one further under the buy. When it fires, the sale goes straight to you, or sells if sales don't need your approval. Your own stops on a stock are yours. An analyst can set its own."
      >
        <AutoStopSetting level="account" ownerId={accountId} />
      </SettingsSection>

      <SettingsSection
        title="Moving a stop"
        description="Who may move a stop on a stock we hold, or a Stop watching line on a stock we watch, the same for every stock and every analyst. After you say No to a stop's sale, the stop stays where it is until you or an agent moves it."
      >
        <AccountSwitchSetting
          id="agents-only-raise-stops"
          label="Agents can only tighten a stop or a Stop watching line"
          description="On: an agent may move a stop on a stock we hold up, never down, and never take it off. On a stock we watch, it may move the Stop watching line closer, never further away, and take it off only with the stock's buy. Only you loosen or remove either, from the stock's page or by approving it in your chat. Off: an agent may lower a stop too, inside the analyst's Stop when buying %, and loosen or remove a Stop watching line."
          initial={account?.agentsOnlyRaiseStops ?? true}
          canEdit={canEdit}
          save={saveAgentsOnlyRaiseStops}
        />
      </SettingsSection>

      <SettingsSection
        title="A holding's sale"
        description="Whether every stock we own must carry a sale, the same for every stock, every analyst and your own edits."
      >
        <AccountSwitchSetting
          id="holding-must-carry-sale"
          label="A holding must carry a sale"
          description="On: a change that would leave a stock we own with no sell trigger, its own or one it inherits from its analyst or this account, is refused. Off: it saves, and the agent is told the stock has no sale, so nothing sells it however far it falls."
          initial={account?.holdingMustCarrySale ?? true}
          canEdit={canEdit}
          save={saveHoldingMustCarrySale}
        />
      </SettingsSection>

      <SettingsSection
        title="Account rules"
        description="Rules for every analyst on this account."
      >
        <LevelTriggersSection level="account" ownerId={accountId} />
      </SettingsSection>

      <SettingsSection
        title="Market"
        description="A trigger on the market belongs to the account, not to a stock. When it fires it starts one Portfolio Manager run for the account, without waiting for Thursday."
      >
        <div className="space-y-3">
          <MarketTriggersSetting accountId={accountId} initial={marketTriggers} canEdit={role !== "VIEWER"} />
          <p className="text-xs text-muted-foreground">
            The S&amp;P is read by SPY against yesterday&rsquo;s close, on the same
            5-minute check as every trigger; the turn is read once, on the
            4:20 PM close. Each fires once, and not again until a 4:20 PM close
            finds it false. Off removes it; on puts it back as it started.
          </p>
        </div>
      </SettingsSection>

      <SettingsSection
        title="How the levels stack"
        description="Most specific wins. An analyst overrides the account; a single thesis overrides them all. Deleting a rung reveals whatever sits beneath it."
      >
        <p className="text-xs text-muted-foreground">
          Rules here can only express things that mean the same on every
          name — a trailing stop, a gain checkpoint, a daily-move rule. An
          absolute price level belongs on the thesis that has that price.
        </p>
      </SettingsSection>

      <SettingsSection
        title="When triggers are checked"
        description="Every 5 minutes from 9:30 to the close on trading days (1 PM on half days). Never before the open, after hours, on weekends or on holidays."
      >
        <p className="text-xs text-muted-foreground">
          A trigger that reads &ldquo;only on the close&rdquo; is checked once,
          at 4:20 PM, on the day&rsquo;s closing price. No order waits at
          Alpaca: a floor broken overnight is acted on at the first check after
          the open. A buy or an add waits for a price from the last 15 minutes;
          a sale or a review doesn&rsquo;t, because missing a sale is worse.
        </p>
      </SettingsSection>
    </div>
  );
}
