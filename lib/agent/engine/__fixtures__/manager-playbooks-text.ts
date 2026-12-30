/**
 * ER-310 (Dec 30, 2026): the Portfolio Manager reads the playbook behind every buy that waits and every stock it would
 * buy, and judges a buy in the words the chat and the runs do (is-it-a-buy.md). Its two parts, old then new.
 */
import { instructionText } from "../instructions";

const swap = (text: string, pairs: ReadonlyArray<readonly [string, string]>) =>
  pairs.reduce((t, [from, to]) => {
    if (!t.includes(from)) throw new Error(`manager playbooks text not found: ${from.slice(0, 60)}`);
    return t.replace(from, () => to);
  }, text);

export const withManagerPlaybooks = (text: string) => {
  const stop = instructionText("stop-doesnt-fit.md");
  return swap(text, [
    [
      "A holding and a watch come back the same way. The desk has read",
      "A holding and a watch come back the same way. With them, read the playbook of every buy that waits and of every stock you would buy (get_playbooks, by the name on the stock's row): a buy its playbook rules out is one to decline, however well the stock ranks. The desk has read",
    ],
    [stop, `${instructionText("is-it-a-buy.md")}\n\n${stop}`],
  ]);
};
