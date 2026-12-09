"use client";

/**
 * A review in one picture: the stock as its analyst reads it on the left, the
 * three questions the analyst answers in the middle (the case, the stock at
 * today's price, whether to act), what the save checks, and what is saved on
 * the right, with the note coming back to the stock for the next review. Same
 * drawing as the trigger loop (fire-canvas.tsx): the wires are measured from
 * the nodes, and on a phone it stacks and the wires drop away. The example
 * stock and its words are invented, for the picture.
 */

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StockLogo } from "@/components/StockLogo";
import { cn } from "@/lib/utils";
import { Card as Node } from "./fire-canvas";
import { Mono } from "./primitives";

type NodeId = "stock" | "q1" | "q2" | "q3" | "checks" | "saved";

/** What the analyst reads on the stock before it answers. */
const READS: readonly { what: string; says: string }[] = [
  { what: "Belief", says: "Security software is consolidating onto one platform, and CrowdStrike is winning it." },
  { what: "KPI", says: "Net new ARR: on track at $350M or more a quarter." },
  { what: "Opinion", says: "Bullish at $212. A buy on a pullback to the 50-day." },
  { what: "Outlook · conviction", says: "Bullish · High" },
  { what: "Activity", says: "The last 3 reviews, the newest news notes and your notes, newest first." },
];

/** The three questions, each with what it decides and this review's answers. */
const QUESTIONS: readonly { id: NodeId; n: number; ask: string; how: string; answers: string[]; wire: string; row: string }[] = [
  {
    id: "q1",
    n: 1,
    ask: "Did the case change?",
    how: "What the news since the last look did to the belief. Start at the KPIs. A move in the price alone is Unchanged. Conviction moves only when the analyst is more or less sure, never against the verdict.",
    answers: ["Verdict: Stronger", "Conviction: High, as it was"],
    wire: "verdict",
    row: "lg:row-start-1",
  },
  {
    id: "q2",
    n: 2,
    ask: "What is the stock worth at today's price?",
    how: "The outlook, and the opinion that explains it. The opinion is rewritten when the call changed: the outlook moved, the case broke, the news or the price changed what we'd do, or a trade is proposed.",
    answers: ["Outlook: Bullish → Neutral", "Opinion: rewritten"],
    wire: "opinion",
    row: "lg:row-start-2",
  },
  {
    id: "q3",
    n: 3,
    ask: "Do we act?",
    how: "Propose a buy, add, trim or sale (code sizes it, you approve it), change a trigger with its reason, or leave it.",
    answers: ["No buy at $250", "Buy trigger: back near the 50-day"],
    wire: "action",
    row: "lg:row-start-3",
  },
];

/** What the save sends back, with what to send, before anything lands. */
const CHECKS: readonly string[] = [
  "No verdict",
  "Conviction moving against the verdict",
  "A new conviction with no reason, or a new outlook with no new opinion",
  "A stock with no outlook yet, and none sent",
  "Broken, with no new opinion",
];

/** What one review leaves behind. */
const SAVED: readonly { what: string; says: string; mono?: string }[] = [
  {
    what: "One Activity item",
    mono: "Reviewed · Before earnings · Thesis stronger",
    says: "The title says why the analyst looked and its verdict on the thesis; under it, what moved (\"Outlook now Bullish · Opinion updated\"); then the note: what happened, why, and what the analyst did; after a report, each KPI's reading.",
  },
  { what: "The thesis", says: "The outlook, conviction and opinion as the note set them. The next look starts from the opinion." },
  { what: "A proposal", says: "Only when a trade is proposed. Its reason is this note, and it waits for you." },
  { what: "Trigger changes", says: "One at a time, each with its reason. In the Activity they sit inside the look's item, counted under its title (\"3 triggers changed\"). A floor only goes up." },
];

interface Wire {
  key: string;
  d: string;
  head: string;
  tag?: { x: number; y: number; text: string };
}

export function LookCanvas() {
  const box = useRef<HTMLDivElement>(null);
  const nodes = useRef<Partial<Record<NodeId, HTMLElement | null>>>({});
  const [wires, setWires] = useState<Wire[]>([]);
  const at = (id: NodeId) => (el: HTMLElement | null) => {
    nodes.current[id] = el;
  };

  const draw = useCallback(() => {
    const c = box.current?.getBoundingClientRect();
    if (!c || window.matchMedia("(max-width: 1023px)").matches) {
      setWires([]);
      return;
    }
    const R = (id: NodeId) => {
      const b = nodes.current[id]?.getBoundingClientRect();
      if (!b) return null;
      return { l: b.left - c.left, r: b.right - c.left, t: b.top - c.top, b: b.bottom - c.top, cx: (b.left + b.right) / 2 - c.left, cy: (b.top + b.bottom) / 2 - c.top };
    };
    const right = (y: number, x: number) => `M${x - 6} ${y - 4} L${x} ${y} L${x - 6} ${y + 4}Z`;
    const up = (x: number, y: number) => `M${x - 4} ${y + 6} L${x} ${y} L${x + 4} ${y + 6}Z`;
    const stock = R("stock");
    const saved = R("saved");
    const checks = R("checks");
    if (!stock || !saved) return;
    const out: Wire[] = [];

    // The stock into each question: the analyst reads the same row for all three.
    for (const q of QUESTIONS) {
      const n = R(q.id);
      if (!n) continue;
      out.push({ key: `stock>${q.id}`, d: `M${stock.r} ${n.cy} H${n.l - 2}`, head: right(n.cy, n.l - 2) });
    }
    // Each question to what it saves, named on the wire.
    for (const q of QUESTIONS) {
      const n = R(q.id);
      if (!n) continue;
      out.push({ key: `${q.id}>saved`, d: `M${n.r} ${n.cy} H${saved.l - 2}`, head: right(n.cy, saved.l - 2), tag: { x: (n.r + saved.l) / 2, y: n.cy, text: q.wire } });
    }
    // The checks gate the save.
    if (checks) out.push({ key: "checks>saved", d: `M${checks.r} ${checks.cy} H${saved.l - 2}`, head: right(checks.cy, saved.l - 2), tag: { x: (checks.r + saved.l) / 2, y: checks.cy, text: "sent back" } });
    // Back to the stock, under everything: the next review reads it first.
    const lowest = Math.max(stock.b, saved.b, checks?.b ?? 0);
    const yb = lowest + 30;
    out.push({
      key: "saved>stock",
      d: `M${saved.cx} ${saved.b} V${yb} H${stock.cx} V${stock.b + 2}`,
      head: up(stock.cx, stock.b + 2),
      tag: { x: (saved.cx + stock.cx) / 2, y: yb, text: "the next look starts from the opinion and the newest Activity" },
    });
    setWires(out);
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
      className="relative overflow-hidden rounded-2xl border bg-muted/40 px-4 py-8 sm:px-9 lg:pb-20"
      style={{ backgroundImage: "radial-gradient(var(--border) 1px, transparent 1.3px)", backgroundSize: "18px 18px" }}
    >
      <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
        {wires.map((w) => (
          <g key={w.key}>
            <path d={w.d} fill="none" strokeWidth={1.4} className="stroke-foreground/30" />
            <path d={w.head} className="fill-foreground/30" />
            {w.tag ? (
              <g>
                <rect x={w.tag.x - (w.tag.text.length * 6.2 + 14) / 2} y={w.tag.y - 9} width={w.tag.text.length * 6.2 + 14} height={18} rx={9} className="fill-background stroke-border" />
                <text x={w.tag.x} y={w.tag.y + 3.5} textAnchor="middle" className="fill-muted-foreground text-xs">
                  {w.tag.text}
                </text>
              </g>
            ) : null}
          </g>
        ))}
      </svg>

      <div className="relative grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_auto] lg:items-center lg:gap-x-28 lg:gap-y-5">
        {/* The stock as its analyst reads it, and what put it in front of the analyst. */}
        <Node ref={at("stock")} className="gap-3 p-4 lg:col-start-1 lg:row-span-4 lg:row-start-1 lg:self-stretch">
          <span className="flex items-center gap-2 text-sm font-medium text-foreground">
            <span className="grid size-6 shrink-0 place-items-center rounded-md border bg-muted text-muted-foreground">
              <FileText className="size-3.5" />
            </span>
            The stock
            <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
              <StockLogo ticker="CRWD" size="xs" />
              CRWD · Watching
            </span>
          </span>

          <span className="flex flex-col gap-1.5 border-t pt-3">
            <Mono className="text-xs uppercase tracking-wide text-muted-foreground">Why it&apos;s here</Mono>
            <span className="text-xs leading-snug text-foreground">The quarter came out, and the stock is up 18% to $250.</span>
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline">Morning run · Report</Badge>
              <Badge variant="outline">or a trigger run</Badge>
            </span>
          </span>

          <span className="flex flex-col gap-2 border-t pt-3">
            <Mono className="text-xs uppercase tracking-wide text-muted-foreground">What the analyst reads</Mono>
            {READS.map((r) => (
              <span key={r.what} className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground">{r.what}</span>
                <span className="text-xs leading-snug text-muted-foreground">{r.says}</span>
              </span>
            ))}
          </span>
        </Node>

        {/* The three questions, in the order an analyst answers them. */}
        {QUESTIONS.map((q) => (
          <Node key={q.id} ref={at(q.id)} className={cn("gap-1.5 px-3.5 py-3 lg:col-start-2", q.row)}>
            <span className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Mono className="grid size-6 shrink-0 place-items-center rounded-md border bg-muted text-xs text-muted-foreground">{q.n}</Mono>
              <span className="min-w-0">{q.ask}</span>
            </span>
            <span className="pl-8 text-xs leading-snug text-muted-foreground">{q.how}</span>
            <span className="flex flex-wrap items-center gap-1.5 pl-8 pt-1">
              {q.answers.map((a) => (
                <Badge key={a} variant="secondary">
                  {a}
                </Badge>
              ))}
            </span>
          </Node>
        ))}

        {/* What the save refuses, each with what to send. */}
        <Node ref={at("checks")} className="gap-1.5 px-3.5 py-3 lg:col-start-2 lg:row-start-4">
          <span className="text-sm font-medium text-foreground">Before the note saves</span>
          <span className="text-xs leading-snug text-muted-foreground">The save sends it back, with what to send, when it has:</span>
          <span className="flex flex-col gap-1 pt-1">
            {CHECKS.map((c) => (
              <span key={c} className="text-xs leading-snug text-foreground">
                {c}
              </span>
            ))}
          </span>
          <span className="pt-1 text-xs leading-snug text-muted-foreground">Everything else is the analyst&apos;s judgment.</span>
        </Node>

        {/* What one look leaves behind. */}
        <Node ref={at("saved")} className="gap-1 p-4 lg:col-start-3 lg:row-span-4 lg:row-start-1 lg:self-stretch lg:justify-center">
          <span className="pb-2 text-sm font-medium text-foreground">What is saved</span>
          {SAVED.map((s) => (
            <span key={s.what} className="flex flex-col gap-0.5 border-t py-2">
              <Mono className="text-xs uppercase tracking-wide text-foreground">{s.what}</Mono>
              {s.mono ? <Mono className="text-xs text-foreground">{s.mono}</Mono> : null}
              <span className="text-xs leading-snug text-muted-foreground">{s.says}</span>
            </span>
          ))}
          <span className="border-t pt-2 text-xs text-muted-foreground">Every word you read is the analyst&apos;s own.</span>
        </Node>
      </div>
    </div>
  );
}
