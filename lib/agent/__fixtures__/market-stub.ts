/** get_market_context and get_writeups as a replay's toolset has them: one line each, taking any arguments. */
export const MARKET_STUBS = {
  get_market_context: { execute: async () => "The market." },
  get_writeups: { execute: async () => "The write-up." },
};

/** What a generateText call was asked: its prompt, or the text of its messages when it opens with up-front calls. */
export const promptOf = (a: { prompt?: string; messages?: Array<{ content: unknown }> }): string =>
  a.prompt ??
  (a.messages ?? [])
    .flatMap((m) => (typeof m.content === "string" ? [m.content] : (m.content as Array<{ text?: string; output?: { value?: string } }>).map((p) => p.text ?? p.output?.value ?? "")))
    .join("\n\n");
