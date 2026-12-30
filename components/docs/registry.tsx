/**
 * Every page of the docs: its address, its name and its group in the docs
 * sidebar. What a page says is its markdown, docs/guide/<folder>/<slug>.md.
 * /docs/[slug] draws it in the docs hub; /how-it-works opens it in a sheet.
 */

import {
  Blocks,
  BookOpen,
  ChartLine,
  Bot,
  CheckCircle2,
  Eye,
  FileText,
  Flag,
  Layers,
  MessageCircle,
  Newspaper,
  PenLine,
  Search,
  Sun,
  Target,
  TrendingUp,
  UserRound,
  Zap,
  type LucideIcon,
} from "lucide-react";

export type DocSlug =
  | "discovery"
  | "writer"
  | "morning-runs"
  | "trigger-runs"
  | "after-the-buy"
  | "market-reviewer"
  | "chat"
  | "portfolio-digest"
  | "portfolio-manager"
  | "look-back"
  | "desk-review"
  | "analyst-builder"
  | "analysts"
  | "theses"
  | "triggers"
  | "situations"
  | "reviews"
  | "approvals"
  | "connected-apps"
  | "performance"
  | "agents"
  | "price-targets"
  | "architecture"
  | "glossary"
  | "situations-library"
  | "trigger-measures"
  | "setups"
  | "compounder"
  | "pullback"
  | "momentum-flag"
  | "before-an-event"
  | "drift"
  | "breakout"
  | "episodic-pivot"
  | "sector-selloff"
  | "saving-a-thesis"
  | "sizing-and-limits"
  | "proposal-to-fill"
  | "trigger-fire-to-run";

export interface DocMeta {
  slug: DocSlug;
  title: string;
  group: "Overview" | "Agents" | "Concepts" | "Playbooks" | "Deep dives" | "Reference";
  blurb: string;
  icon: LucideIcon;
}

export const DOCS: readonly DocMeta[] = [
  { slug: "discovery", title: "Discovery", group: "Agents", icon: Search, blurb: "Five agents on a clock, and chat when you ask, find stocks that fit an analyst and send the best to the Writer." },
  { slug: "writer", title: "The Writer", group: "Agents", icon: PenLine, blurb: "Researches one stock in depth and writes its thesis and its first triggers." },
  { slug: "morning-runs", title: "Morning runs", group: "Agents", icon: Sun, blurb: "On its run days, each analyst reads its whole book and answers every stock in a situation." },
  { slug: "trigger-runs", title: "Trigger runs", group: "Agents", icon: Zap, blurb: "A trigger fires and the analyst looks at that one stock within minutes." },
  { slug: "after-the-buy", title: "After the buy", group: "Agents", icon: CheckCircle2, blurb: "Minutes after a buy or an add fills, puts the playbook's holding triggers on the stock, fitted to the thesis." },
  { slug: "market-reviewer", title: "Market Reviewer", group: "Agents", icon: Newspaper, blurb: "Every weekday at 9:00, researches the market itself and writes the market digest and notes on the stocks it touches." },
  { slug: "chat", title: "Chat", group: "Agents", icon: MessageCircle, blurb: "Talk to one analyst, or to the whole account." },
  { slug: "portfolio-digest", title: "The Portfolio Digest", group: "Agents", icon: FileText, blurb: "At 8 PM, your account's day, written from one snapshot of your portfolio." },
  { slug: "portfolio-manager", title: "Portfolio Manager", group: "Agents", icon: FileText, blurb: "Once a week, reads the whole account and decides where the money belongs." },
  { slug: "look-back", title: "The look back", group: "Agents", icon: Eye, blurb: "Fridays after the close, grades what the desk did four weeks back and names what to act on now." },
  { slug: "desk-review", title: "The desk review", group: "Agents", icon: Layers, blurb: "On the 1st of each month, reads how the desk is set up and suggests one or two changes, each a button away." },
  { slug: "analyst-builder", title: "Analyst builder", group: "Agents", icon: UserRound, blurb: "Interviews you and proposes a whole analyst, checked against today's market." },
  { slug: "theses", title: "Theses", group: "Concepts", icon: FileText, blurb: "A belief we can be wrong about, and the triggers that act on it." },
  { slug: "triggers", title: "Triggers", group: "Concepts", icon: Zap, blurb: "One sentence each: sell below, add above, review every 30 days." },
  { slug: "analysts", title: "Analysts", group: "Concepts", icon: UserRound, blurb: "A trading style with its own universe, sizing and sell rules." },
  { slug: "situations", title: "Situations", group: "Concepts", icon: Flag, blurb: "The eleven reasons a stock needs an answer today." },
  { slug: "reviews", title: "How a review works", group: "Concepts", icon: Eye, blurb: "One analyst answers one stock: what the news did to the case, what the stock is worth now, and whether to act, saved as one note." },
  { slug: "approvals", title: "Approvals", group: "Concepts", icon: CheckCircle2, blurb: "Analysts propose. You approve. A proposal waits 3 trading days by default, until you answer it." },
  { slug: "connected-apps", title: "ChatGPT and Claude", group: "Concepts", icon: Blocks, blurb: "Ask about your desk from either one: how to connect it, what it can read, and what it can never do." },
  { slug: "performance", title: "Performance", group: "Concepts", icon: ChartLine, blurb: "How the trades did, what the agents decided and how it turned out, and whether the runs worked." },
  { slug: "agents", title: "How an agent is built", group: "Concepts", icon: Bot, blurb: "The five parts of every agent, how to change one, and how a change is checked." },
  { slug: "price-targets", title: "Price targets", group: "Concepts", icon: Target, blurb: "The house sets none, and there is no plan. A stock has its triggers; the Street's targets are a card and a price a trigger can watch." },
  { slug: "compounder", title: "Compounder accumulation", group: "Playbooks", icon: TrendingUp, blurb: "Great businesses held for years: who belongs, how it buys in two halves, how it sells, and why." },
  { slug: "pullback", title: "Pullback to a rising average", group: "Playbooks", icon: TrendingUp, blurb: "A leader bought the day it turns up off its rising average: who belongs, the turn, the floor under the average, and why." },
  { slug: "drift", title: "Drift after earnings", group: "Playbooks", icon: TrendingUp, blurb: "A report the market took hard and higher, bought while it holds: who belongs, the report day's numbers, holding to the next report, and why." },
  { slug: "momentum-flag", title: "Momentum-leader flag", group: "Playbooks", icon: TrendingUp, blurb: "A leader that already ran, bought as it breaks out of a tight flag: who belongs, the floor, how the Tech Leaders seat sells it, and why." },
  { slug: "before-an-event", title: "Before an event", group: "Playbooks", icon: TrendingUp, blurb: "The run-up into a dated yes-or-no decision: who belongs, the new-high buy in its window, out a week before, holding through at a size a no can't hurt, and why." },
  { slug: "breakout", title: "Base breakout", group: "Playbooks", icon: TrendingUp, blurb: "A leader bought the day it breaks out of a tight base on heavy volume: who belongs, what it expects, a close back under the pivot, the floor, and why." },
  { slug: "episodic-pivot", title: "Episodic pivot", group: "Playbooks", icon: TrendingUp, blurb: "A neglected stock that gaps up on news that changes its numbers: who belongs, the one buy, the third off after a week, what it expects, and why." },
  { slug: "sector-selloff", title: "Leader after a sector sell-off", group: "Playbooks", icon: TrendingUp, blurb: "A leader knocked down with its whole group, bought back as the selling ends: who belongs, the higher low, the group's turn, the add at the 50-day, and why." },
  { slug: "architecture", title: "Architecture", group: "Overview", icon: Layers, blurb: "How the pieces fit: data, the record, the clocks, the read, the agents and the gate." },
  { slug: "glossary", title: "Glossary", group: "Overview", icon: BookOpen, blurb: "Every term the app, the docs and the agents use, a sentence each." },
  { slug: "saving-a-thesis", title: "Saving a thesis", group: "Deep dives", icon: PenLine, blurb: "How every agent edit lands or is refused: a save is a patch, one trigger at a time, floors only go up." },
  { slug: "sizing-and-limits", title: "Sizing and limits", group: "Deep dives", icon: Layers, blurb: "How big a trade is: the analyst's trade size, full or half, an add half of it, never past the most in one stock." },
  { slug: "proposal-to-fill", title: "From proposal to fill", group: "Deep dives", icon: CheckCircle2, blurb: "A trade's life from the agent's call through approval, the broker and the fill." },
  { slug: "trigger-fire-to-run", title: "From fire to run", group: "Deep dives", icon: Zap, blurb: "The five-minute check, what fires, and where each fire goes." },
  { slug: "situations-library", title: "Situations library", group: "Reference", icon: Flag, blurb: "Every situation: each code, what it means and the exact text an agent is sent." },
  { slug: "trigger-measures", title: "Trigger measures", group: "Reference", icon: Zap, blurb: "Every condition a trigger can watch, its numbers, variables and settings, and the shape it's saved in." },
  { slug: "setups", title: "Playbooks", group: "Reference", icon: BookOpen, blurb: "Every playbook: what must be true first, the triggers each writes, and when it has failed." },
];

export function docBySlug(slug: string): DocMeta | undefined {
  return DOCS.find((d) => d.slug === slug);
}

/** The README is the Overview; it lives at /docs/overview. */
export const OVERVIEW = "README";

/** The front door, /docs: no doc of its own, just the cards. */
export const HOME = "home";

/** The sidebar's groups, in order, as docs/guide/ is foldered. */
export const GROUPS: ReadonlyArray<{ label: string; group: DocMeta["group"] }> = [
  { label: "Start here", group: "Overview" },
  { label: "Agents", group: "Agents" },
  { label: "Concepts", group: "Concepts" },
  { label: "Playbooks", group: "Playbooks" },
  { label: "Deep dives", group: "Deep dives" },
  { label: "Reference", group: "Reference" },
];

export const docHref = (slug: string) => (slug === OVERVIEW ? "/docs/overview" : `/docs/${slug}`);
