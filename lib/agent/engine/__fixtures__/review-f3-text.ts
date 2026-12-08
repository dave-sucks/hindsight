/**
 * Expert review F3's second read (Dec 7, 2026): the Writer's playbook choice tells a Need about the business (met to
 * name the playbook) from one about the chart, the market or the calendar (what its buy line waits for).
 */
const WAS = `read against the stock's data and its returns. A playbook that waits for a window`;
const IS = `read against the stock's data and its returns. A Need about the business (its returns, its growth, its years of record) must be met to name the playbook; a Need about the chart, the market or the calendar is what its buy line waits for. A playbook that waits for a window`;

/** The Writer's own text as it reads since F3's second read. */
export const withF3WriterNeeds = (text: string) => text.split(WAS).join(IS);
