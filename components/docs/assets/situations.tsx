"use client";

/**
 * How a stock gets put up for an answer: a trigger of its own or one of three
 * checks in the code raises a situation, worked out on every read. A stock
 * with any is on the day's work list; one with none is a quiet line. Each
 * reads as situationLabels words it. Wires are measured from the boxes; on a
 * phone it stacks and they drop away.
 */

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { StockLogo } from "@/components/StockLogo";
import { Mono } from "../primitives";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { SITUATIONS, situationSaid, type SituationCode } from "@/lib/agent/situations";

const INPUTS: readonly { title: string; sub: string }[] = [
  { title: "One of its triggers", sub: "Sell, Trim, Buy, Add or Review: it fired, or its review came due" },
  { title: "Check: its floor", sub: "The floor lags the gain, sits past the widest stop, or there is none" },
  { title: "Check: a recent sale", sub: "Sold in the last two weeks, not looked at since" },
  { title: "Check: promoted to live", sub: "A paper analyst went live" },
];

const STOCKS: readonly { s: string; situations: readonly string[] }[] = [
  { s: "MU", situations: ["Review · every 30 days", "Floor to fix"] },
  { s: "CRWD", situations: ["Possible buy · above $52.25"] },
  { s: "LLY", situations: [] },
];

export function SituationFlow() {
  const box = useRef<HTMLDivElement>(null);
  const inputs = useRef<(HTMLDivElement | null)[]>([]);
  const stocks = useRef<(HTMLDivElement | null)[]>([]);
  const core = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<{ d: string; head: string }[]>([]);

  const draw = useCallback(() => {
    const c = box.current?.getBoundingClientRect();
    const m = core.current?.getBoundingClientRect();
    if (!c || !m || window.matchMedia("(max-width: 767px)").matches) {
      setPaths([]);
      return;
    }
    const rel = (b: DOMRect) => ({ l: b.left - c.left, r: b.right - c.left, cy: (b.top + b.bottom) / 2 - c.top });
    const mid = rel(m);
    const out: { d: string; head: string }[] = [];
    const elbow = (x0: number, y0: number, x1: number, y1: number) => {
      const mx = (x0 + x1) / 2;
      return { d: `M${x0} ${y0} L${mx} ${y0} L${mx} ${y1} L${x1} ${y1}`, head: `M${x1 - 6} ${y1 - 4} L${x1} ${y1} L${x1 - 6} ${y1 + 4}Z` };
    };
    for (const el of inputs.current) {
      if (!el) continue;
      const a = rel(el.getBoundingClientRect());
      out.push(elbow(a.r, a.cy, mid.l - 2, mid.cy));
    }
    for (const el of stocks.current) {
      if (!el) continue;
      const b = rel(el.getBoundingClientRect());
      out.push(elbow(mid.r, mid.cy, b.l - 2, b.cy));
    }
    setPaths(out);
  }, []);

  useLayoutEffect(() => {
    draw();
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(el);
    return () => ro.disconnect();
  }, [draw]);

  return (
    <div
      ref={box}
      className="relative overflow-hidden rounded-lg border bg-muted/40 p-4 sm:p-6"
      style={{ backgroundImage: "radial-gradient(var(--border) 1px, transparent 1.3px)", backgroundSize: "18px 18px" }}
    >
      <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
        {paths.map((p, i) => (
          <g key={i}>
            <path d={p.d} fill="none" strokeWidth={1.2} className="stroke-foreground/25" />
            <path d={p.head} className="fill-foreground/25" />
          </g>
        ))}
      </svg>

      <div className="relative grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1.1fr)] md:items-center md:gap-x-14">
        <div className="flex flex-col gap-2">
          <Mono className="pb-1 text-xs uppercase tracking-wide text-muted-foreground">What raises one</Mono>
          {INPUTS.map((x, i) => (
            <div
              key={x.title}
              ref={(el) => {
                inputs.current[i] = el;
              }}
              className="rounded-md border bg-background px-3 py-2"
            >
              <p className="text-xs font-medium text-foreground">{x.title}</p>
              <p className="text-xs text-muted-foreground">{x.sub}</p>
            </div>
          ))}
        </div>

        <div ref={core} className="rounded-md border bg-background px-3 py-3 text-center">
          <p className="text-sm font-medium text-foreground">Every read</p>
          <p className="mt-1 text-xs text-muted-foreground">Worked out fresh each time, never stored</p>
          <Mono className="mt-2 block text-xs text-muted-foreground">situationsFor()</Mono>
        </div>

        <div className="flex flex-col gap-2">
          <Mono className="pb-1 text-xs uppercase tracking-wide text-muted-foreground">Its situations</Mono>
          {STOCKS.map((x, i) => (
            <div
              key={x.s}
              ref={(el) => {
                stocks.current[i] = el;
              }}
              className="flex flex-col gap-2 rounded-md border bg-background px-3 py-2.5"
            >
              <div className="flex items-center gap-2">
                <StockLogo ticker={x.s} size="xs" />
                <span className="text-xs font-medium text-foreground">{x.s}</span>
                <Mono className="ml-auto text-xs uppercase tracking-wide text-muted-foreground">{x.situations.length ? "Work list" : "Quiet"}</Mono>
              </div>
              {x.situations.length ? (
                <div className="flex flex-wrap gap-1">
                  {x.situations.map((s) => (
                    <span key={s} className="rounded border px-1.5 py-px text-xs text-foreground">
                      {s}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Nothing to answer: one line in the read</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * How one situation reads in each place it shows, above its text on the
 * Situations library page (`situation-named CODE`). Every place prints the
 * same tag (lib/agent/situations.ts `situationLabels`): the decision on the
 * table, then why.
 * The examples are worded here; a real one carries the stock's own trigger.
 */
const EXAMPLE: Record<SituationCode, string> = {
  PROMOTED_AWAITING: "Promoted to live",
  SALE_FIRED: "Possible sell · below $804",
  BUY_FIRED: "Possible buy · a close above $52.25",
  ADD_FIRED: "Possible add · up 10% on the day",
  REPORT_AHEAD: "Review · earnings within 5 days",
  REPORT: "Review · traded its report in the last 1 trading day",
  FILING: "Review · filed something material with the SEC",
  NEWS: "Review · down 4% on the day, on twice the volume",
  PROTECTION: "Floor to fix · 20.5% under what we paid, widest stop 10%",
  REVIEW_DUE: "Review · every 30 days, 3 days overdue",
  SOLD_ONE_REVIEW: "Just sold",
};

/** Situations a check in the code raises, never a trigger: the stock's page has no pill to mark for them. */
const NO_TRIGGER = new Set<SituationCode>(["PROMOTED_AWAITING", "PROTECTION"]);

function NamedRow({ where, children }: { where: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-baseline sm:gap-4">
      <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:w-56">{where}</span>
      <span className="min-w-0 text-sm text-foreground">{children}</span>
    </div>
  );
}

export function SituationNamed({ arg }: { arg?: string }) {
  const code = arg as SituationCode;
  const s = SITUATIONS[code];
  if (!s) return null;
  const said = EXAMPLE[code];
  const sold = code === "SOLD_ONE_REVIEW";
  return (
    <Card>
      <CardContent>
        <div className="flex flex-col divide-y">
          <NamedRow where="In the stock table">
            {sold ? <span className="text-muted-foreground">Not in it: a sold stock is neither held nor watched.</span> : <Badge variant="secondary">{said}</Badge>}
          </NamedRow>
          <NamedRow where="On the stock's page">
            {sold ? (
              <span className="text-muted-foreground">Nothing: the stock is sold.</span>
            ) : NO_TRIGGER.has(code) ? (
              <span className="text-muted-foreground">Nothing: no trigger raised it, so there is no pill to mark.</span>
            ) : (
              <span className="flex items-center gap-1.5">
                <span className="proposal-dot size-1.5 shrink-0 rounded-full bg-brand-blue" />
                <span>A breathing dot on the pill of the trigger that raised it</span>
              </span>
            )}
          </NamedRow>
          <NamedRow where="On the stock's row, as an agent reads it">
            <Mono>{sold ? `sold_to_review: [{ ticker, sold_on, ask, situations: ["${situationSaid(code)}"] }]` : `situations: ["${said}"]`}</Mono>
          </NamedRow>
          <NamedRow where="Its instructions arrive as">
            <Mono>{`guidance["${situationSaid(code)}"]`}</Mono> in the morning run&apos;s list{sold ? "" : ", or with the fire in a trigger run"}
          </NamedRow>
        </div>
      </CardContent>
    </Card>
  );
}
