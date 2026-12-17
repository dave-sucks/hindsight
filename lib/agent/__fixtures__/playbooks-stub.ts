/** get_playbooks as a replay's toolset has it: one line for every run, taking any arguments. */
export const PLAYBOOKS_STUB = { execute: async () => "The playbooks." };

/** What a generateText call was asked: its prompt, or the text of its messages when it opens with up-front calls. */
export const promptOf = (a: { prompt?: string; messages?: Array<{ content: unknown }> }): string =>
  a.prompt ??
  (a.messages ?? [])
    .flatMap((m) => (typeof m.content === "string" ? [m.content] : (m.content as Array<{ text?: string; output?: { value?: string } }>).map((p) => p.text ?? p.output?.value ?? "")))
    .join("\n\n");
