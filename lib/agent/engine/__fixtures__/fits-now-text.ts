/**
 * Dec 9, 2026 (docs/plans/MISSING_PLAYBOOKS_2026-12-09.md): the Review trigger for a setup you are waiting to see is
 * every run's line, not the Writer's alone. It leaves writer.md for the shared rules, worded for any run. Each old
 * text, then the new.
 */
const REVIEW_LINE = " When you don't know yet which buy the stock will give, a Review trigger is the right line: its reason says what you are waiting to see.";
const GIVE_BACK = "a give-back protects a gain the stock already made.";

/** The Writer's own text since the move: the sentence is the rules'. */
export const withFitsNowWriter = (text: string) => text.split(REVIEW_LINE).join("");

/** The shared rules since the move: a stock may carry several triggers, and a Review is the line for a setup still to come. */
export const withFitsNowRules = (text: string) =>
  text
    .split(GIVE_BACK)
    .join(`${GIVE_BACK} A stock may carry several buys, sales and Reviews at once. When you are waiting to see a setup the stock may give, a Review trigger is the right line, and its reason says what you are waiting to see.`);

/**
 * The reviewers' fixes (Dec 9, #1393): when a playbook changes is the shared text's (what-holds.md), and a holding takes
 * none of a watch's buys (a watch's Reviews stay through the fill, #1400). The Holding refresh's text, old then new.
 */
export const withFitsNowRefresh = (text: string) =>
  text
    .split(" It changes when the stock has become another kind of stock, not when it is having a bad month: a weak chart is what the playbook's sell lines are for.")
    .join(" A weak chart is what the playbook's sell lines are for.")
    .split("The playbook's triggers for a watched stock don't apply to a stock we own: put none of them on.")
    .join("The playbook's buys for a watched stock don't apply to a stock we own: put none of them on.");

/** The Portfolio Manager's text since the reviewers' fixes: a playbook switch is the analyst's run that sees the stock, not the Writer's. Old, then new. */
export const withFitsNowManager = (text: string) =>
  text
    .split("- a buy line its analyst should re-aim, because the stock has run away from it: send it to research and say why in the brief;")
    .join("- a buy line its analyst should re-aim, because the stock has run away from it: say so in a note on the stock, naming the playbook that fits what it is doing now; its analyst's run that next sees the stock moves it;")
    .split("- A holding traded on a playbook it no longer fits goes to research the same way: name the playbook you would put it on and why, and the Writer decides.")
    .join("- A holding traded on a playbook it no longer fits: write a note on the stock naming the playbook you would put it on and why; its analyst's run that next sees the stock decides.");
