"use client";

/**
 * The Guide's opening: one stock's life across the agents, start to finish.
 * Discovery finds it, the Writer writes its thesis, a morning review leaves
 * it alone, its buy trigger fires and a buy is proposed, and you check a
 * headline in chat before saying yes. The list on the left is the agents,
 * closed to just their names; the open one says one sentence and links to
 * its page. The conversation on the right streams in with the chat's own
 * parts, rising from a still composer scoped to the analyst, and moves on
 * when it finishes. Every ticker and number is an example.
 */

import { useEffect, useState } from "react";
import { ArrowRight, ArrowUp, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatMock, Tk, type ChatStep } from "./chat-mock";
import { Mono } from "./primitives";
import type { DocSlug } from "./registry";

const STEP_MS = 2600;
const HOLD_MS = 7000;

const CHAPTERS: ReadonlyArray<{ name: string; doc: DocSlug; blurb: string; steps: readonly ChatStep[] }> = [
  {
    name: "Discovery",
    doc: "discovery",
    blurb: "You ask for new names. CRWD beat, raised its year and held the gap, so Discovery sends it to the Writer.",
    steps: [
      { kind: "user", text: "Find drift names off this week's reports." },
      {
        kind: "tools",
        label: "Pulling reported earnings outside your coverage (+1 more)",
        rows: [
          { text: "41 companies reported in the last 3 days · 9 beat by 5% or more" },
          { text: "Screening for Post-earnings drift: 3 held their gap and fit the analyst" },
        ],
      },
      { kind: "text", text: <><Tk s="CRWD" c={6.8} /> is the cleanest: beat by 9%, raised the year, held the gap on 3× volume. Sending it to the Writer.</> },
      { kind: "tools", label: "Dispatching $CRWD thesis-writer", rows: [{ ticker: "CRWD", action: "watch", text: "With the Writer · its playbook's watch triggers come back with the thesis" }] },
    ],
  },
  {
    name: "Thesis Writer",
    doc: "writer",
    blurb: "The Writer researches CRWD in depth, names its playbook and writes its thesis, and the playbook's watch triggers go on: the buy, the line that ends the watch, a review.",
    steps: [
      {
        kind: "tools",
        label: "Researching $CRWD (+3 more)",
        rows: [
          { text: "Earnings: beat 8 of the last 8 · guidance raised twice this year" },
          { text: "Filings: the 10-Q and two insider sales, both planned" },
        ],
        sources: [
          { provider: "Finnhub", title: "CRWD earnings history", url: "https://finnhub.io" },
          { provider: "SEC", title: "CRWD 10-Q", url: "https://www.sec.gov" },
        ],
      },
      {
        kind: "tools",
        label: "Writing the thesis on $CRWD",
        rows: [
          { ticker: "CRWD", action: "watch", text: "Belief: drifts higher into the next report as estimates rise" },
          { text: "Buy if within 2% of the 20-day average · about $401" },
          { text: "Stop watching if below $384 · only on the close" },
        ],
      },
      { kind: "text", text: <>On the watchlist. It buys only on a pullback to the 20-day, not at today&apos;s pop.</> },
    ],
  },
  {
    name: "Morning Review",
    doc: "morning-runs",
    blurb: "On its run days the analyst reads its whole book. Nothing changed on CRWD, so it gets one line and waits.",
    steps: [
      { kind: "reasoning", text: "Reading the book before the open. Only stocks in a situation need a decision." },
      {
        kind: "tools",
        label: "Reading your book",
        rows: [
          { ticker: "NVDA", tag: "Listed", text: "Up 21% with a floor below cost · needs a decision" },
          { ticker: "CRWD", tag: "Quiet", text: "$418.20 · buy $401 · next review Oct 14" },
        ],
      },
      { kind: "text", text: <><Tk s="CRWD" c={-0.4} /> is quiet: still above its buy level, nothing new. It waits.</> },
    ],
  },
  {
    name: "Acting on Triggers",
    doc: "trigger-runs",
    blurb: "Three days later CRWD pulls back to its 20-day. The buy trigger fires and the analyst proposes the buy.",
    steps: [
      { kind: "tools", label: "Trigger fired on $CRWD", rows: [{ ticker: "CRWD", text: "Buy if within 2% of the 20-day average · $404.10 now" }] },
      { kind: "reasoning", text: "The pullback its buy waited for. The drift is intact and nothing in the news is against it." },
      { kind: "tools", label: "Proposing a buy of $CRWD", rows: [{ ticker: "CRWD", action: "buy", tag: "Proposal", text: "14 shares at about $404 · sent for your approval" }] },
      { kind: "text", text: <>Proposed. It waits in your queue until you say yes.</> },
    ],
  },
  {
    name: "Chat",
    doc: "chat",
    blurb: "Before approving, you ask about a headline. The analyst checks it against the thesis, and the decision is yours.",
    steps: [
      { kind: "user", text: "Saw a headline about a CrowdStrike outage. Does that change the buy?" },
      {
        kind: "tools",
        label: 'Searching the web for "CrowdStrike outage"',
        rows: [{ text: "A regional incident on one product, resolved in 40 minutes" }],
        sources: [{ provider: "Web", title: "CrowdStrike status incident", url: "https://www.crowdstrike.com" }],
      },
      { kind: "tools", label: "Reading $CRWD's thesis", rows: [{ ticker: "CRWD", text: "Would prove it wrong: a close under the gap day's low · not hit" }] },
      { kind: "text", text: <>It&apos;s minor and already fixed, and nothing the thesis rests on moved. The buy still fits. It&apos;s in your queue when you&apos;re ready.</> },
    ],
  },
];

/** The analyst the whole story works for. */
const ANALYST = "PEAD Specialist";

/** The chat's composer, drawn still: scoped to the analyst, the way the chat shows it. */
function MockComposer({ analyst }: { analyst: string }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 rounded-xl border bg-background/80 p-2.5 backdrop-blur-sm" aria-hidden>
      <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground">
        <span className="size-1.5 rounded-full bg-muted-foreground/70" />
        {analyst}
        <X className="size-3 text-muted-foreground/70" />
      </span>
      <span className="flex items-center justify-between gap-3 pl-1">
        <span className="text-sm font-light text-muted-foreground/60">Ask about {analyst}…</span>
        <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground">
          <ArrowUp className="size-4" />
        </span>
      </span>
    </div>
  );
}

/** The line under the open chapter, filling until the next one. */
function Progress({ ms }: { ms: number }) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setFull(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <span
      className="absolute -bottom-px left-0 h-px bg-foreground transition-[width] ease-linear motion-reduce:hidden"
      style={{ width: full ? "100%" : "0%", transitionDuration: `${ms}ms` }}
    />
  );
}

export function StockStory({ onOpen }: { onOpen: (slug: DocSlug) => void }) {
  const [i, setI] = useState(0);
  const c = CHAPTERS[i];
  const ms = c.steps.length * STEP_MS + HOLD_MS;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setTimeout(() => setI((x) => (x + 1) % CHAPTERS.length), ms);
    return () => window.clearTimeout(id);
  }, [i, ms]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
      <ol className="flex flex-col">
        {CHAPTERS.map((x, j) => {
          const open = j === i;
          return (
            <li key={x.name} className="relative border-b">
              <button
                type="button"
                onClick={() => setI(j)}
                aria-expanded={open}
                className={cn(
                  "flex w-full items-center justify-between gap-3 py-3.5 text-left text-base font-medium transition-colors",
                  open ? "text-foreground" : "text-muted-foreground/60 hover:text-foreground",
                )}
              >
                {x.name}
                <Mono className="text-xs font-normal tabular-nums">{String(j + 1).padStart(2, "0")}</Mono>
              </button>
              {open ? (
                <div className="flex flex-col items-start gap-3 pb-4">
                  <p className="text-sm leading-6 text-muted-foreground">{x.blurb}</p>
                  <button
                    type="button"
                    onClick={() => onOpen(x.doc)}
                    className="inline-flex items-center gap-1 text-sm font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    How it works
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
              ) : null}
              {open ? <Progress key={i} ms={ms} /> : null}
            </li>
          );
        })}
      </ol>
      {/* One tall frame that never changes size: the chat rises from the
          composer, and older lines fade out under the top edge. */}
      <div
        className="flex h-[80vh] max-h-[52rem] min-h-[34rem] flex-col rounded-2xl border bg-muted/40 px-4 pb-4 sm:px-10 sm:pb-8"
        style={{ backgroundImage: "radial-gradient(var(--border) 1px, transparent 1.3px)", backgroundSize: "18px 18px" }}
      >
        <div
          className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col justify-end overflow-hidden pb-4"
          style={{ maskImage: "linear-gradient(to bottom, transparent, black 18%)", WebkitMaskImage: "linear-gradient(to bottom, transparent, black 18%)" }}
        >
          <ChatMock key={i} title={c.name} steps={c.steps} play bare stepMs={STEP_MS} />
        </div>
        <MockComposer analyst={ANALYST} />
      </div>
    </div>
  );
}
