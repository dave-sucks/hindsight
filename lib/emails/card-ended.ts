/**
 * The email when a trade card's wait ran out with no answer (expert review
 * 1.13-1): the trade wasn't made, and its analyst sees it on its next review.
 */
import { sendEmail } from "@/lib/email";
import { getEmailRecipients } from "./recipients";
import { appBaseUrl, escapeHtml } from "./trade-card";
import { tradeWords } from "@/lib/proposals/one-card";

export async function sendCardEndedEmail(args: { accountId: string; userId: string; ticker: string; intent: string | null; quantity: number }): Promise<boolean> {
  const to = await getEmailRecipients(args.accountId, "TRADE_PROPOSALS", { fallbackUserId: args.userId });
  if (to.length === 0) return true;
  const trade = tradeWords(args.intent, args.quantity);
  const subject = `${args.ticker}: ${trade} waited for you and ran out of time`;
  const url = `${appBaseUrl()}/stocks/${encodeURIComponent(args.ticker)}`;
  const html = `<p>${escapeHtml(`The proposal for ${trade} of ${args.ticker} reached the end of its wait with no answer, so nothing was traded. Its analyst sees it on its next look.`)}</p><p><a href="${url}">Open ${escapeHtml(args.ticker)}</a></p>`;
  const sent = await Promise.all(to.map((address) => sendEmail({ to: address, subject, html })));
  return sent.some(Boolean);
}
