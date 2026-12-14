/**
 * read_knowledge_library — surfaces the curated knowledge library to
 * the Analyst Builder, Editor, and Manager agents.
 *
 * Topic modes:
 *   - "archetype" → full StrategyArchetype by ID (or index if id omitted)
 *   - "setup"     → full Setup (a buy pattern, TRADING_PLAYBOOK.md Part D)
 *                   by ID, or the index of all of them (DAV-244)
 *   - "source"    → full SourceEntry by ID (or index if id omitted)
 *   - "signal"    → full SignalType by ID (or index if id omitted)
 *   - "situation" → a situation's skill by its code (or the list): what to
 *                   find out, what can follow and what done looks like
 *
 * The builder calls this after the user describes what they want, so
 * it can propose an analyst grounded in a real archetype rather than
 * free-form. The editor uses it when a user says "make it more
 * aggressive" — the archetype delta guides what actually to change.
 *
 * The model reads text (`libraryForModel`): an entry's one text, a list a
 * line each. A playbook is its one text (`playbookText`), the same a run on
 * a stock reads, and the list is each playbook's line (`playbookLine`).
 * Before ER-150 the whole envelope went to the model, a playbook in it twice:
 * as an object and as its text.
 */

import { z } from "zod";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolContext } from "@/lib/agent/tool-context";
import type { ToolSource, ToolUIItem } from "@/lib/agent/tool-result";
import {
  getArchetype,
  archetypeIndex,
  getSource,
  sourceIndex,
  getSignalType,
  signalIndex,
  getPodcastFormat,
  podcastFormatIndex,
  getSetup,
  setupIndex,
  playbookTitle,
  setupsForAnalyst,
} from "@/lib/agent/knowledge";
import type { SetupOverrides } from "@/lib/agent/knowledge/setup-overrides";
import { loadPlaybooks } from "@/lib/agent/knowledge/load-playbook";
import { playbookLine, playbookText } from "@/lib/agent/knowledge/playbooks";
import { SITUATIONS, situationNamed } from "@/lib/agent/situations";
import { situationText, skillIndex } from "@/lib/agent/situation-skills";

const schema = z.object({
  topic: z.enum(["archetype", "setup", "source", "signal", "situation", "podcast-format"]).describe(
    "Which catalog to query: 'archetype' for trading styles, 'setup' for the playbooks (buy patterns), 'source' for research sources, 'signal' for signal types, 'situation' for a situation by its name on the stock's row, 'podcast-format' for podcast structural formats.",
  ),
  id: z.string().optional().describe(
    "The entry ID (e.g. 'PEAD', 'BASE_BREAKOUT', 'SEC_EDGAR', 'INSIDER_BUYING', 'DAILY_NEWS_BRIEF'). Leave empty to list the index.",
  ),
});

const LIBRARY_DESCRIPTION =
    "Read an entry from the Hindsight knowledge library — curated strategy archetypes (trading), the playbooks (buy patterns: what must be true, how a buy is confirmed, and the triggers each one writes), vetted research sources, the signal-type taxonomy, the situations (what an analyst finds out, what can follow and what done looks like when a stock is in one; read it before you act on a stock's situation), AND podcast format archetypes (craft library for the podcast builder/editor). " +
    "Call with {topic:'archetype'|'setup'|'source'|'signal'|'situation'|'podcast-format'} and optionally an id. Without an id you get the index; with an id you get the full entry. " +
    "Trading builders/editors: use this BEFORE suggest_config to ground in a real archetype. " +
    "Podcast builders/editors: use this with topic:'podcast-format' BEFORE suggest_podcast_config to pick a structural format (Daily News Brief, Weekly Roundup, Interview Show, Essay & Analysis, Recap & Reaction, Daily Tracker, Explainer Deep Dive) and adapt it to the user's pitch.";

/** The runs on stocks and analysts (the chat, the agents): the library they can use, without the builders' catalogs. The account's runs are among them. */
const STOCK_RUNS = new Set(["PRINCIPAL_CHAT", "MORNING_PLAN", "INTRADAY_TACTICAL", "THESIS_WRITER", "AFTER_BUY", "PORTFOLIO_MANAGER", "LOOK_BACK"]);

export const readKnowledgeLibrary = defineTool({
  description: LIBRARY_DESCRIPTION,
  // The chat reads what it can use on a stock or an analyst: the signal types belonged to the news pipeline that was
  // deleted, and the podcast formats are the podcast builder's (expert review F1). The builders' text is unchanged.
  descriptionFor: (ctx) =>
    STOCK_RUNS.has(ctx.runMode ?? "")
      ? "Reads an entry from the library: a playbook in full, the same text a run on a stock reads (what it is, what qualifies, how to read it, its rules and its lines); read a playbook in full before you buy on it or move a stock onto it. Or a situation (what an analyst finds out and what can follow when a stock is in one; read it before you act on a stock's situation), a trading style, or a research source. With no id you get the list; with an id, the whole entry."
      : LIBRARY_DESCRIPTION,
  schema,
  schemaFor: (ctx, whole) =>
    STOCK_RUNS.has(ctx.runMode ?? "")
      ? whole.extend({
          topic: z
            .enum(["setup", "situation", "archetype", "source"])
            .describe("'setup': a playbook. 'situation': a situation, by its name on the stock's row. 'archetype': a trading style. 'source': a research source."),
          id: z.string().optional().describe("The entry's id from the list (BASE_BREAKOUT, SEC_EDGAR). Leave it out for the list."),
        })
      : whole,
  ui: "tool-ui" as const,
  groupId: "Knowledge",
  forModel: (result) => libraryForModel(result),

  progressLabel: (args) => {
    const humanize = (id: string) =>
      id
        .toLowerCase()
        .split(/[_\s]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    if (args.topic === "archetype") {
      return args.id
        ? `Reading the ${humanize(args.id)} playbook`
        : "Reading the playbooks";
    }
    if (args.topic === "setup") {
      return args.id
        ? `Reading the ${humanize(args.id)} playbook`
        : "Reading the playbooks";
    }
    if (args.topic === "signal") {
      return args.id
        ? `Reading the ${humanize(args.id)} signal type`
        : "Reading the signal types";
    }
    if (args.topic === "situation") {
      const code = situationNamed(args.id);
      return code ? `Reading what "${SITUATIONS[code].name}" asks` : "Reading the situations";
    }
    if (args.topic === "podcast-format") {
      return args.id
        ? `Reading the ${humanize(args.id)} podcast format`
        : "Reading the podcast formats";
    }
    // topic === "source"
    return args.id
      ? `Reading ${humanize(args.id)}'s source profile`
      : "Reading the research sources";
  },

  execute: async (args, ctx) => withListTable(await readLibrary(args, ctx)),
});

/** The library's read, by topic and id. */
async function readLibrary(args: z.infer<typeof schema>, ctx: ToolContext) {
    const { topic, id } = args;

    // Preview N names inline in the summary so the reader can see what's
    // actually in each catalog without expanding the row. Caps at 5 names
    // + "… and N more" so the line stays on-card.
    const previewNames = (names: string[]): string => {
      if (names.length === 0) return "(empty)";
      if (names.length <= 5) return names.join(", ");
      return `${names.slice(0, 5).join(", ")}, and ${names.length - 5} more`;
    };

    if (topic === "archetype") {
      if (!id) {
        const index = archetypeIndex();
        return {
          summary: `${index.length} playbooks: ${previewNames(index.map((a) => a.name))}`,
          data: {
            topic: "archetype" as const,
            mode: "index" as const,
            count: index.length,
            index,
          },
          // No sources on index views — browsing the catalog isn't a
          // citable claim. Entry loads still emit a source for the
          // specific playbook the agent actually read.
          sources: [],
        };
      }
      const entry = getArchetype(id);
      if (!entry) {
        return {
          summary: `Unknown playbook: ${id}`,
          data: {
            topic: "archetype" as const,
            mode: "entry" as const,
            found: false,
            id,
            hint: `Available playbooks: ${archetypeIndex().map((a) => a.name).join(", ")}`,
          },
          sources: [],
        };
      }
      return {
        summary: `Loaded the ${entry.name} playbook`,
        data: {
          topic: "archetype" as const,
          mode: "entry" as const,
          found: true,
          entry,
          // `content` is the full human-readable text the agent actually
          // read. ToolUIRenderer renders the text via the generic fallback in the
          // tool row — same pattern Claude/Notion use. No custom card.
          content: formatArchetypeMarkdown(entry, await loadSetupOverrides(ctx.accountId)),
        },
        // No source emission — the playbook IS the tool row itself,
        // expandable to show the full content. A citation chip would
        // imply an external reference, which this isn't.
        sources: [],
      };
    }

    if (topic === "setup") {
      if (!id) {
        const index = setupIndex();
        return {
          summary: `${index.length} playbooks: ${previewNames(index.map((x) => x.name))}`,
          data: { topic: "setup" as const, mode: "index" as const, count: index.length, index },
          sources: [],
        };
      }
      const overrides = await loadSetupOverrides(ctx.accountId);
      const entry = getSetup(id, overrides);
      if (!entry) {
        return {
          summary: `Unknown playbook: ${id}`,
          data: {
            topic: "setup" as const,
            mode: "entry" as const,
            found: false,
            id,
            hint: `Available playbooks: ${setupIndex().map((x) => x.id).join(", ")}`,
          },
          sources: [],
        };
      }
      // The account's playbook, as Settings → Playbook lists it; unread, none.
      const all = await loadPlaybooks(ctx.accountId);
      const templates = all ? all(entry.id) : null;
      const content = playbookText(entry, templates);
      return {
        summary: `Loaded the ${entry.words.name} playbook`,
        data: {
          topic: "setup" as const,
          mode: "entry" as const,
          found: true,
          id: entry.id,
          content,
          // The page's row: the playbook's text and where it lives; the page draws it as one line that opens it. The model reads `content` (libraryForModel).
          items: [{ kind: "generic" as const, text: content, link: { href: "/settings/playbook", label: "Open the playbook" } }],
        },
        sources: [],
      };
    }

    if (topic === "situation") {
      const index = skillIndex();
      const code = situationNamed(id);
      const entry = index.find((x) => x.id === code);
      // By name only: the tool takes the name, and the model reads no code (expert review F3, second read of #1321).
      if (!entry) {
        return {
          summary: id ? `Unknown situation: ${id}` : `${index.length} situations: ${index.map((x) => x.name).join(", ")}`,
          data: { topic: "situation" as const, mode: "index" as const, ...(id ? { found: false } : {}), count: index.length, index: index.map((x) => ({ name: x.name })) },
          sources: [],
        };
      }
      return {
        summary: `Loaded what "${entry.name}" asks`,
        data: { topic: "situation" as const, mode: "entry" as const, found: true, entry: { name: entry.name }, content: situationText(entry.id, null) },
        sources: [],
      };
    }

    if (topic === "source") {
      if (!id) {
        const index = sourceIndex();
        return {
          summary: `${index.length} research sources: ${previewNames(index.map((s) => s.name))}`,
          data: {
            topic: "source" as const,
            mode: "index" as const,
            count: index.length,
            index,
          },
          sources: [],
        };
      }
      const entry = getSource(id);
      if (!entry) {
        return {
          summary: `Unknown source: ${id}`,
          data: {
            topic: "source" as const,
            mode: "entry" as const,
            found: false,
            id,
            hint: `Known sources: ${sourceIndex().slice(0, 15).map((s) => s.name).join(", ")}…`,
          },
          sources: [],
        };
      }
      return {
        summary: `Loaded source profile: ${entry.name}`,
        data: {
          topic: "source" as const,
          mode: "entry" as const,
          found: true,
          entry,
          content: formatSourceMarkdown(entry),
        },
        sources: [],
      };
    }

    if (topic === "podcast-format") {
      if (!id) {
        const index = podcastFormatIndex();
        return {
          summary: `${index.length} podcast formats: ${previewNames(index.map((f) => f.name))}`,
          data: {
            topic: "podcast-format" as const,
            mode: "index" as const,
            count: index.length,
            index,
          },
          sources: [],
        };
      }
      const entry = getPodcastFormat(id);
      if (!entry) {
        return {
          summary: `Unknown podcast format: ${id}`,
          data: {
            topic: "podcast-format" as const,
            mode: "entry" as const,
            found: false,
            id,
            hint: `Available formats: ${podcastFormatIndex().map((f) => f.name).join(", ")}`,
          },
          sources: [],
        };
      }
      return {
        summary: `Loaded the ${entry.name} podcast format`,
        data: {
          topic: "podcast-format" as const,
          mode: "entry" as const,
          found: true,
          entry,
          content: formatPodcastFormatMarkdown(entry),
        },
        sources: [],
      };
    }

    // topic === "signal"
    if (!id) {
      const index = signalIndex();
      return {
        summary: `${index.length} signal types: ${previewNames(index.map((s) => s.name))}`,
        data: {
          topic: "signal" as const,
          mode: "index" as const,
          count: index.length,
          index,
        },
        sources: [],
      };
    }
    const entry = getSignalType(id);
    if (!entry) {
      return {
        summary: `Unknown signal type: ${id}`,
        data: {
          topic: "signal" as const,
          mode: "entry" as const,
          found: false,
          id,
          hint: `Known signal types: ${signalIndex().map((s) => s.name).join(", ")}`,
        },
        sources: [],
      };
    }
    return {
      summary: `Loaded signal type: ${entry.name}`,
      data: {
        topic: "signal" as const,
        mode: "entry" as const,
        found: true,
        entry,
        content: formatSignalMarkdown(entry),
      },
      sources: [],
    };
}


/** Each list's first column on the run page. */
const LIST_COLUMN: Record<string, string> = { setup: "Playbook", archetype: "Archetype", situation: "Situation", source: "Source", "podcast-format": "Format", signal: "Signal" };

/**
 * A list read as the run page draws it: the one table, a row per entry, by its name and, when the list says
 * it, what it is (a playbook's own words, an archetype's tagline). The model reads the same list as lines
 * (`libraryForModel`). Before the ER-150 review the page drew only the count and a few names.
 */
function withListTable<R extends { summary: string; data: unknown; sources: ToolSource[] }>(r: R): R {
  const data = r.data as { topic?: string; index?: Array<{ id?: string; name?: string; tagline?: string }> } | null;
  if (!data || !Array.isArray(data.index) || !data.index.length) return r;
  // The owner's page names an entry by its name; its id is the model's (`libraryForModel`).
  const named = (x: { id?: string; name?: string }) => x.name ?? x.id ?? "";
  const what = (x: { id?: string; tagline?: string }) => (data.topic === "setup" && x.id ? getSetup(x.id)?.words.about : x.tagline) ?? "";
  const said = data.index.some((x) => what(x));
  const item: ToolUIItem = {
    kind: "table",
    columns: [LIST_COLUMN[data.topic ?? ""] ?? "Name", ...(said ? ["What it is"] : [])],
    rows: data.index.map((x) => ({ cells: [named(x), ...(said ? [what(x)] : [])] })),
  };
  return { ...r, data: { ...data, items: [item] } };
}

/**
 * What the model reads of a reply: an entry's one text; a list, a line each (a playbook's line from its writer, any
 * other entry by its name and id, and its tagline when it has one: the builder offers archetypes by it); an id it
 * doesn't know, the list of those it does. A failed read is its sentence.
 */
export function libraryForModel(result: { ok: boolean; summary?: string; data?: unknown; error?: string }): unknown {
  if (!result.ok) return result.error ?? "The library couldn't be read.";
  const data = (result.data ?? {}) as { topic?: string; found?: boolean; content?: unknown; index?: Array<{ id?: string; name?: string; tagline?: string }>; hint?: string };
  if (typeof data.content === "string") return data.content;
  if (Array.isArray(data.index)) {
    const line = (x: { id?: string; name?: string; tagline?: string }) => {
      const setup = data.topic === "setup" && x.id ? getSetup(x.id) : undefined;
      if (setup) return playbookLine(setup);
      const named = x.id && x.name ? `${x.name} (${x.id})` : (x.name ?? x.id ?? "");
      return x.tagline ? `${named}: ${x.tagline}` : named;
    };
    return [...(data.found === false && result.summary ? [result.summary] : []), ...data.index.map((x) => `- ${line(x)}`)].join("\n");
  }
  return [result.summary, data.hint].filter(Boolean).join(". ");
}

// ── Markdown formatters (content shown in the expanded Tool UI row) ──

type ArchetypeEntry = ReturnType<typeof getArchetype>;
type SourceEntryType = ReturnType<typeof getSource>;
type SignalEntry = ReturnType<typeof getSignalType>;
type PodcastFormatEntry = ReturnType<typeof getPodcastFormat>;

function humanizeToken(s: string): string {
  return s
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

// Plain text formatters — no markdown headings, no ** bold, no list
// markers. Output is a flat text block the Tool UI shows with
// whitespace-pre-wrap so it visually matches the other tool-call content
// bodies (Reading Signals, Reading Morning Briefing, etc).

function formatArchetypeMarkdown(entry: NonNullable<ArchetypeEntry>, overrides?: SetupOverrides): string {
  const lines: string[] = [];
  lines.push(entry.name);
  if (entry.tagline) lines.push(entry.tagline);
  lines.push("");
  lines.push(`Direction: ${humanizeToken(entry.directionBias)}`);
  lines.push("");
  if (entry.edge) {
    lines.push("Why the edge exists:");
    lines.push(entry.edge);
    lines.push("");
  }
  if (entry.primarySignals?.length) {
    lines.push("Signals that fire this:");
    lines.push(entry.primarySignals.map(humanizeToken).join(", "));
    lines.push("");
  }
  if (entry.keySources?.length) {
    lines.push("Research sources it leans on:");
    lines.push(entry.keySources.map(humanizeToken).join(", "));
    lines.push("");
  }
  // What suggest_config fills in when the builder names this playbook.
  const cap = (n?: number) => (n != null ? `$${n.toLocaleString()}` : "any");
  lines.push("Comes with (suggest_config fills these in):");
  // By name and id, as every analyst's playbooks are named (`setupsForAnalyst`): none chosen, the eight it trades.
  lines.push(`  playbooks: ${setupsForAnalyst(entry.setupIds, overrides).map(playbookTitle).join(", ")}${entry.setupIds.length ? " (the first is its signature)" : ""}`);
  lines.push(`  stocks held at once: ${entry.maxOpenPositions}`);
  lines.push(`  market cap: ${cap(entry.fence?.marketCapMin)}–${cap(entry.fence?.marketCapMax)} (the sectors are the owner's choice)`);
  lines.push("");
  if (entry.promptSkeleton) {
    lines.push("Strategy, in seven parts:");
    lines.push(entry.promptSkeleton);
    lines.push("");
  }
  if (entry.watchOutFor?.length) {
    lines.push("Watch out for:");
    entry.watchOutFor.forEach((w) => lines.push(`  • ${w}`));
    lines.push("");
  }
  return lines.join("\n").trim();
}


function formatSourceMarkdown(entry: NonNullable<SourceEntryType>): string {
  const lines: string[] = [];
  lines.push(entry.name);
  if ("domain" in entry && entry.domain) lines.push(`https://${entry.domain}`);
  lines.push("");
  const fields: Array<[string, unknown]> = Object.entries(entry).filter(
    ([k]) => !["id", "name", "domain"].includes(k),
  );
  for (const [k, v] of fields) {
    if (v == null) continue;
    const label = humanizeToken(k);
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      lines.push(`${label}: ${v.map((x) => String(x)).join(", ")}`);
    } else if (typeof v === "object") {
      lines.push(`${label}: ${JSON.stringify(v)}`);
    } else {
      lines.push(`${label}: ${String(v)}`);
    }
  }
  return lines.join("\n").trim();
}

function formatPodcastFormatMarkdown(entry: NonNullable<PodcastFormatEntry>): string {
  const lines: string[] = [];
  lines.push(entry.name);
  lines.push(entry.tagline);
  lines.push("");
  lines.push(
    `Episode length: ~${Math.round(entry.recommendedEpisodeSeconds / 60)} min · ${entry.recommendedSegmentCount} segments · cadence ${entry.defaultCadence}`,
  );
  lines.push("");
  lines.push("When this format fits:");
  lines.push(entry.description);
  lines.push("");
  lines.push("Segment templates (adapt the prompt to the user's specific topic — do NOT copy verbatim):");
  for (const seg of entry.segmentTemplates) {
    lines.push(`  • ${seg.name} (~${Math.round(seg.targetSeconds / 60)} min)`);
    lines.push(`    ${seg.segmentPrompt}`);
    if (seg.monitorHints.length) {
      lines.push(`    Monitor pattern hints:`);
      seg.monitorHints.forEach((h) => lines.push(`      - ${h}`));
    }
  }
  lines.push("");
  lines.push("Host style hints:");
  entry.hostStyleHints.forEach((h) => lines.push(`  • ${h}`));
  lines.push("");
  lines.push("Sourcing playbook (how to translate user's topic + outlets into Monitor rows):");
  lines.push(entry.sourcingPlaybook);
  lines.push("");
  lines.push("Elicitation questions to ask via ask_question BEFORE suggest_podcast_config:");
  entry.elicitationQuestions.forEach((q, i) => {
    lines.push(`  ${i + 1}. ${q.question}${q.multiSelect ? "  [multi-select]" : ""}`);
    q.options.forEach((opt) => {
      lines.push(`     - ${opt.label}${opt.description ? ` — ${opt.description}` : ""}`);
    });
  });
  lines.push("");
  lines.push("Watch out for:");
  entry.watchOutFor.forEach((w) => lines.push(`  • ${w}`));
  return lines.join("\n").trim();
}

function formatSignalMarkdown(entry: NonNullable<SignalEntry>): string {
  const lines: string[] = [];
  lines.push(entry.name);
  lines.push("");
  const fields: Array<[string, unknown]> = Object.entries(entry).filter(
    ([k]) => !["id", "name"].includes(k),
  );
  for (const [k, v] of fields) {
    if (v == null) continue;
    const label = humanizeToken(k);
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      lines.push(`${label}: ${v.map((x) => String(x)).join(", ")}`);
    } else if (typeof v === "object") {
      lines.push(`${label}: ${JSON.stringify(v)}`);
    } else {
      lines.push(`${label}: ${String(v)}`);
    }
  }
  return lines.join("\n").trim();
}
