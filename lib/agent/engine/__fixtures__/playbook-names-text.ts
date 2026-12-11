/**
 * ER-150, the playbook (one text, sent once a run): the analyst's brief names its playbooks in one line, by name and id.
 * Before, it listed each with what it is ("- Base breakout (BASE_BREAKOUT): <what it is>"), the line its run read again
 * at the head of the playbook's one text. This turns an old brief's list into the line it is now.
 */
export function withPlaybookNames(brief: string): string;
export function withPlaybookNames(brief: string | undefined): string | undefined;
export function withPlaybookNames(brief: string | undefined): string | undefined {
  if (brief === undefined) return undefined;
  return brief.replace(/\n\nPlaybooks:\n((?:- [^\n]*(?:\n|$))+)/, (_m, list: string) => {
    const names = list
      .split("\n")
      .filter((l) => l.startsWith("- "))
      .map((l) => {
        const title = l.slice(2).match(/^(.+? \([A-Z_]+\)): /)?.[1];
        if (!title) throw new Error(`an old brief's playbook line with no name and id: "${l.slice(0, 60)}"`);
        return title;
      });
    return `\n\nPlaybooks: ${names.join(", ")}${list.endsWith("\n") ? "\n" : ""}`;
  });
}
