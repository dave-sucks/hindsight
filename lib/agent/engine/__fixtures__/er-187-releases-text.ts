/**
 * ER-187 (2026-12-15): a report out before the Market Reviewer writes is told with its number, against what was
 * expected and how futures took it, or the digest says the number couldn't be found; an event's link is the page that
 * sets its date (Dec 15: November PPI listed as "due at 8:30 a.m. ET" at 9:00, with no number).
 */
const EVENTS_WAS = "one line per date: the date, the event, its link.";
const EVENTS_IS = "one line per date: the date, the event, and its link, to the page that sets its date.";
const CALENDAR = "The calendar barely changes in a week; your searches are worth more on the market.\n";
const RELEASED =
  "- A report released before you write, as most of these are at 8:30 in the morning, is no longer upcoming: it is the market's news. Give its number against what was expected and how futures took it, linked, or say you couldn't find the number. Traders come to the open with the number, not its date.\n";

export const withEr187Releases = (text: string): string => {
  for (const was of [EVENTS_WAS, CALENDAR]) if (!text.includes(was)) throw new Error(`er-187-releases-text: not found: ${was.slice(0, 60)}`);
  return text.replace(EVENTS_WAS, EVENTS_IS).replace(CALENDAR, CALENDAR + RELEASED);
};
