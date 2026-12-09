/**
 * Chrome notifications for a new proposal, while the app is open in a tab
 * (`components/ProposalWatch.tsx`). Browser-only and personal: the choice
 * lives in this browser's localStorage, beside Chrome's own permission for
 * the site, which only Chrome can take back.
 */

const KEY = "hindsight:proposal-alerts";

export type DesktopAlertState = "on" | "off" | "blocked" | "unsupported";

function supported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function desktopAlertState(): DesktopAlertState {
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  return window.localStorage.getItem(KEY) === "off" ? "off" : "on";
}

/** Turns alerts on (asking Chrome first if it hasn't been asked) or off. */
export async function setDesktopAlerts(on: boolean): Promise<DesktopAlertState> {
  if (!supported()) return "unsupported";
  if (!on) {
    window.localStorage.setItem(KEY, "off");
    return desktopAlertState();
  }
  if (Notification.permission === "default") await Notification.requestPermission();
  window.localStorage.setItem(KEY, "on");
  return desktopAlertState();
}

/** Shows one notification if alerts are on; the click brings the tab forward. */
export function showDesktopAlert(title: string, body: string, tag: string, onClick: () => void): void {
  if (desktopAlertState() !== "on") return;
  try {
    const n = new Notification(title, { body, tag, requireInteraction: true });
    n.onclick = () => {
      window.focus();
      onClick();
      n.close();
    };
  } catch {
    // Some browsers (Android Chrome) only notify from a service worker.
  }
}
