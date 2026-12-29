"use client";

/**
 * The plain parts of a doc page: headings, paragraphs, lists, a few
 * example prompts, and the inline references that name a tool or another
 * agent inside a sentence. Docs are mostly text; the visual assets sit
 * between paragraphs where a picture explains faster.
 *
 *   <P>It pulls <ToolRef name="get_stocks" /> and sends the best to <AgentRef slug="writer" />.</P>
 *
 * A ToolRef opens the tool's dialog. An AgentRef opens that agent's page, in
 * the sheet on /docs or as its own page on /docs/<slug>.
 */

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Blocks, BookOpen, Bot, ChartLine, CheckCircle2, Eye, FileText, Flag, Layers, MessageCircle, Newspaper, PenLine, Search, Sun, Target, TrendingUp, UserRound, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatMock, type ChatStep } from "./chat-mock";
import { Mono } from "./primitives";
import type { DocSlug } from "./registry";
import { SourceMark, ToolDialog, useDocsTools } from "./tool-catalog";

export function H2({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h3 id={id} className="scroll-mt-20 text-lg font-medium text-foreground">
      {children}
    </h3>
  );
}

export function P({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-6 text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">{children}</p>;
}

export function Ul({ children }: { children: ReactNode }) {
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-6 text-muted-foreground marker:text-muted-foreground/50 [&_strong]:font-medium [&_strong]:text-foreground">
      {children}
    </ul>
  );
}

/** One block of doc text: a heading and what follows it, spaced like a page. */
export function DocSection({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <H2 id={id}>{title}</H2>
      {children}
    </section>
  );
}

const pill = "mx-0.5 inline-flex items-center gap-1 rounded-md border bg-muted/50 px-1.5 py-px align-baseline text-xs leading-5 text-foreground transition-colors";

/** A tool named in a sentence: its source's logo and its name. Opens the tool's dialog. */
export function ToolRef({ name }: { name: string }) {
  const tool = useDocsTools().find((t) => t.code === name);
  const [open, setOpen] = useState(false);
  if (!tool) return <Mono className={pill}>{name}</Mono>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn(pill, "hover:bg-muted")} title={tool.summary}>
        <SourceMark source={tool.sources[0]} size="xs" />
        <Mono>{name}</Mono>
      </button>
      <ToolDialog tool={open ? tool : null} onClose={() => setOpen(false)} />
    </>
  );
}

/** Every page a sentence can link, by slug: keyed by DocSlug, so a page missing here fails the typecheck. */
const REFS: Record<DocSlug, { title: string; icon: LucideIcon }> = {
  discovery: { title: "Discovery", icon: Search },
  writer: { title: "the Writer", icon: PenLine },
  "morning-runs": { title: "the morning run", icon: Sun },
  "trigger-runs": { title: "the trigger run", icon: Zap },
  "after-the-buy": { title: "After the buy", icon: CheckCircle2 },
  chat: { title: "chat", icon: MessageCircle },
  "market-reviewer": { title: "the Market Reviewer", icon: Newspaper },
  "portfolio-digest": { title: "the Portfolio Digest", icon: FileText },
  "portfolio-manager": { title: "the Portfolio Manager", icon: FileText },
  "look-back": { title: "the look back", icon: Eye },
  "desk-review": { title: "the desk review", icon: Layers },
  "analyst-builder": { title: "the analyst builder", icon: UserRound },
  theses: { title: "theses", icon: FileText },
  triggers: { title: "triggers", icon: Zap },
  analysts: { title: "analysts", icon: UserRound },
  situations: { title: "situations", icon: Flag },
  reviews: { title: "how a review works", icon: Eye },
  approvals: { title: "approvals", icon: CheckCircle2 },
  "connected-apps": { title: "ChatGPT and Claude", icon: Blocks },
  performance: { title: "Performance", icon: ChartLine },
  agents: { title: "how an agent is built", icon: Bot },
  "price-targets": { title: "price targets", icon: Target },
  architecture: { title: "the architecture", icon: Layers },
  glossary: { title: "the glossary", icon: BookOpen },
  "situations-library": { title: "the situations library", icon: Flag },
  "trigger-measures": { title: "the trigger measures", icon: Zap },
  setups: { title: "the setups", icon: BookOpen },
  compounder: { title: "the compounder playbook", icon: TrendingUp },
  pullback: { title: "the pullback playbook", icon: TrendingUp },
  "momentum-flag": { title: "the momentum-flag playbook", icon: TrendingUp },
  "before-an-event": { title: "the before-an-event playbook", icon: TrendingUp },
  drift: { title: "the drift playbook", icon: TrendingUp },
  breakout: { title: "the breakout playbook", icon: TrendingUp },
  "episodic-pivot": { title: "the episodic pivot playbook", icon: TrendingUp },
  "sector-selloff": { title: "the sector sell-off playbook", icon: TrendingUp },
  "saving-a-thesis": { title: "saving a thesis", icon: PenLine },
  "sizing-and-limits": { title: "sizing and limits", icon: Layers },
  "proposal-to-fill": { title: "from proposal to fill", icon: CheckCircle2 },
  "trigger-fire-to-run": { title: "from fire to run", icon: Zap },
};

/** Another page named in a sentence, an agent or a concept. Opens it. */
export function DocRef({ slug, children }: { slug: keyof typeof REFS; children?: ReactNode }) {
  const pathname = usePathname();
  const a = REFS[slug];
  const href = pathname === "/how-it-works" ? `/how-it-works?doc=${slug}` : `/docs/${slug}`;
  return (
    <Link href={href} scroll={false} className={cn(pill, "font-medium hover:bg-muted")}>
      <a.icon className="size-3 text-muted-foreground" />
      {children ?? a.title}
    </Link>
  );
}

/** The older name, for pages written before concepts could be linked too. */
export const AgentRef = DocRef;

/** A conversation shown as the docs' one kind of picture: the chat on the dotted ground, nothing around it. */
export function ChatExample({ steps, caption }: { steps: readonly ChatStep[]; caption?: string }) {
  return (
    <figure className="flex flex-col gap-2">
      <div
        className="rounded-2xl border bg-muted/40 px-4 py-6 sm:px-6"
        style={{ backgroundImage: "radial-gradient(var(--border) 1px, transparent 1.3px)", backgroundSize: "18px 18px" }}
      >
        <ChatMock title={caption ?? "Example"} steps={steps} bare />
      </div>
      {caption ? <figcaption className="text-xs text-muted-foreground">{caption}</figcaption> : null}
    </figure>
  );
}
