import type { UIMessage } from "ai";
import { joinCutSentences } from "./join-text";

const message = (...texts: string[]): UIMessage => ({ id: "m", role: "assistant", parts: texts.map((text) => ({ type: "text", text })) });
const textsOf = (m: UIMessage) => m.parts.map((p) => (p.type === "text" ? p.text : p.type));

describe("a sentence cut by its citations is drawn whole", () => {
  it("Claude's pieces, as a Dec 18 chat saved them", () => {
    const [m] = joinCutSentences([message("The stock is ", "down 20.1% for the year", ", and it bounced from ", "a low on Dec 11", ". Its risks are Musk's control (", "82% of the voting power", ")")]);
    expect(textsOf(m)).toEqual(["The stock is down 20.1% for the year, and it bounced from a low on Dec 11. Its risks are Musk's control (82% of the voting power)"]);
  });

  it("OpenAI's separate messages stay separate paragraphs", () => {
    const parts = ["That would change the read.", "**Note on MU · medium · weaker**"];
    expect(textsOf(joinCutSentences([message(...parts)])[0])).toEqual(parts);
  });

  it("a tool call between two texts keeps them apart, and a message with nothing to join is the same object", () => {
    const m = { id: "m", role: "assistant", parts: [{ type: "text", text: "Looking " }, { type: "step-start" }, { type: "text", text: "at MU." }] } as UIMessage;
    expect(joinCutSentences([m])[0]).toBe(m);
  });

  it("a message is joined once: the same object comes back each time", () => {
    const m = message("It trades at ", "$17.53");
    expect(joinCutSentences([m])[0]).toBe(joinCutSentences([m])[0]);
  });
});
