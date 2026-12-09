"use client";

/**
 * The switch for Chrome notifications on a new proposal
 * (`lib/notify/desktop-alerts.ts`). Turning it on asks Chrome for permission
 * the first time; once Chrome blocks the site, only Chrome can unblock it.
 */

import { useEffect, useState } from "react";
import { InfoRow } from "@/components/ui/info-row";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { desktopAlertState, setDesktopAlerts, showDesktopAlert, type DesktopAlertState } from "@/lib/notify/desktop-alerts";

const DESCRIPTION: Record<DesktopAlertState, string> = {
  on: "On. A proposal that comes in while Hindsight is open in a tab you're not looking at pops up on your desktop.",
  off: "Off. Turning it on asks Chrome for permission.",
  blocked: "Chrome is blocking notifications for this site. Allow them in the site settings (the icon left of the address), then reload.",
  unsupported: "This browser can't show notifications from a page.",
};

export function DesktopAlertsForm() {
  const [state, setState] = useState<DesktopAlertState | null>(null);

  useEffect(() => {
    setState(desktopAlertState());
  }, []);

  async function toggle(on: boolean) {
    setState(await setDesktopAlerts(on));
  }

  function test() {
    const failed = () => toast.error("Chrome couldn't show it.");
    const sent = showDesktopAlert("Proposal · Buy AAPL", "A test alert from Hindsight.", `hindsight-test-${Date.now()}`, () => {}, failed);
    if (sent) toast("Test sent. If nothing popped up, check System Settings → Notifications → Google Chrome.");
    else failed();
  }

  return (
    <>
      <InfoRow
        label="New proposals"
        description={state ? DESCRIPTION[state] : undefined}
        border={false}
      >
        <Switch
          checked={state === "on"}
          disabled={state === null || state === "blocked" || state === "unsupported"}
          onCheckedChange={toggle}
          aria-label="New proposals"
        />
      </InfoRow>
      {state === "on" && (
        <InfoRow label="Send a test" border={false}>
          <Button variant="outline" size="sm" onClick={test}>
            Test
          </Button>
        </InfoRow>
      )}
    </>
  );
}
