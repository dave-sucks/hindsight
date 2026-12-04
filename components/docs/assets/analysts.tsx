"use client";

import { CalendarClock, Rocket, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { P, Ul } from "../doc-text";
import { DocAccordion, DocAccordions, DocFact, Stage } from "../primitives";
import { useDocsSetups } from "../tool-catalog";
import { PillRow } from "../trigger-bits";

const ANALYSTS = [
  {
    name: "PEAD Specialist",
    icon: Rocket,
    style: "Post-earnings drift, long only",
    body: "Buys a stock the market took hard and higher on its report, in the days after, and holds it to the next report. Never before a report.",
    rule: { action: "EXIT", when: { watch: "move", is: "below", value: 20, variable: "peak" }, why: "Its give-back: 20% off the high, while still up on the buy.", level: "ANALYST" },
    pos: "sm:mr-24",
  },
  {
    name: "Secular Compounder",
    icon: ShieldCheck,
    style: "Long-term compounders",
    body: "Owns great businesses for years, bought on the compounder playbook. Sells when the business breaks or a sell line it set fires.",
    rule: { action: "EXIT", when: { watch: "move", is: "below", value: 15, variable: "peak" }, why: "Its give-back: 15% off the high, while still up on the buy.", level: "ANALYST" },
    pos: "sm:mx-12",
  },
  {
    name: "Catalyst Event PM",
    icon: CalendarClock,
    style: "The run-up into an FDA decision",
    body: "Buys the run-up into a drug or device decision on a set date, and is out before the answer. Paused since Dec 3, 2026.",
    rule: { action: "REVIEW", when: { watch: "from_date", is: "before", value: 10, variable: "event" }, why: "Ten days before the decision.", level: "ANALYST" },
    pos: "sm:ml-24",
  },
] as const;

/** The playbooks with a buy of their own, one accordion each: what it is, what it needs, how it fails, and its triggers. */
export function Playbook() {
  const setups = useDocsSetups().filter((s) => s.role === "ENTRY");
  if (setups.length === 0) return null;
  return (
    <DocAccordions>
      {setups.map((s) => (
        <DocAccordion key={s.id} title={s.name}>
          <P>{s.summary}</P>
          <DocFact label="What it needs">
            <Ul>
              {s.preconditions.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </Ul>
          </DocFact>
          <DocFact label="How it fails">
            <Ul>
              {s.failureSigns.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </Ul>
          </DocFact>
          {s.confirmation.length ? (
            <DocFact label="A buy is confirmed by">
              <Ul>
                {s.confirmation.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </Ul>
            </DocFact>
          ) : null}
          {s.triggers.map((g) => (
            <DocFact key={g.label} label={g.label}>
              <Ul>
                {g.sentences.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </Ul>
            </DocFact>
          ))}
        </DocAccordion>
      ))}
    </DocAccordions>
  );
}

/** Three analysts side by side, each with its style and the one rule its holdings inherit. */
export function AnalystStyles() {
  return (
    <Stage label="Your analysts">
      <div className="flex flex-col gap-3 py-1">
        {ANALYSTS.map((a) => (
          <div key={a.name} className={cn("flex flex-col gap-3 rounded-2xl border bg-background p-4 shadow-sm", a.pos)}>
            <span className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-lg bg-muted text-foreground">
                <a.icon className="size-4" />
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-medium text-foreground">{a.name}</span>
                <span className="text-xs text-muted-foreground">{a.style}</span>
              </span>
            </span>
            <p className="text-sm text-muted-foreground">{a.body}</p>
            <div className="border-t pt-3">
              <PillRow action={a.rule.action} specs={[a.rule]} />
            </div>
          </div>
        ))}
      </div>
    </Stage>
  );
}
