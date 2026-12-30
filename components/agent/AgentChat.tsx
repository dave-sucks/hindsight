"use client";

/**
 * AgentChat — unified chat component for all three surfaces:
 *   - research-run: live agent run + follow-up conversation (the chat alone)
 *   - builder: analyst creation chat
 *   - editor: analyst editing chat
 *
 * The only chat component. Replaces AgentThread, AnalystBuilderChat,
 * AnalystChatProvider, and AnalystEditorChatWithInitial.
 * Uses the unified /api/agent/[mode] route.
 */

import { useMemo, useCallback, useTransition, useState, useRef, useEffect } from "react";
import type { UIMessage } from "ai";
import type { ReactNode } from "react";
import type { AgentMode } from "@/lib/agent/modes";
import { MODES, RESEARCH_MODEL_OPTIONS } from "@/lib/agent/modes";
import { ChatRuntime } from "@/components/chat/chat-runtime";
import { Thread, type WelcomeConfig } from "@/components/assistant-ui/thread";
import { RunContext } from "@/components/agent/RunContext";
import type { CallView } from "@/lib/agent/run-requests";
import type { HindsightComposerFeatures } from "@/components/assistant-ui/hindsight-composer";
import { HindsightComposer } from "@/components/assistant-ui/hindsight-composer";
import { ToolUICallbacksProvider } from "@/components/assistant-ui/tool-uis";
import { useAutoSend, useComposerDraft } from "@/hooks/useAutoSend";
import { useSavedAnswerRecovery } from "@/hooks/useSavedAnswerRecovery";
import { useEarlierCalls } from "@/hooks/useEarlierCalls";
import type { ThreadCursor } from "@/lib/agent/run-thread";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  createAnalystFromBuilder,
  updateAnalystFromBuilder,
} from "@/lib/actions/analyst.actions";
import { toApplyInput, toCreateInput } from "@/components/analysts/builder-config";
import type { AgentConfigData } from "@/components/domain/agent-config-card";
import { PanelRightOpen, Sparkles, X } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { TranscriptRow, type TranscriptRowData } from "@/components/ui/transcript-row";
import { ThesisCardRenderer } from "@/components/agent/renderers/ThesisCardRenderer";
import { normalizeToolResult } from "@/lib/agent/tool-result";

// ── Model preference storage key ──────────────────────────────────────────────
const MODEL_PREF_KEY = "hindsight_research_model";

function getStoredModel(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(MODEL_PREF_KEY);
}

function storeModel(value: string) {
  localStorage.setItem(MODEL_PREF_KEY, value);
}

// ── Default welcome configs + composer features per mode ──────────────────────

const BUILDER_WELCOME: WelcomeConfig = {
  title: "Create a new analyst",
  subtitle:
    "Describe the trading strategy you want — I'll build a custom analyst for you.",
  icon: (
    <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
      <Sparkles className="size-5" />
    </div>
  ),
};

const EDITOR_WELCOME: WelcomeConfig = {
  title: "Edit your analyst",
  subtitle: "Ask questions about the current strategy or suggest changes.",
};

// Podcast-builder welcome — see docs/PODCAST_PLAN.md.
const PODCAST_BUILDER_WELCOME: WelcomeConfig = {
  title: "Create a new podcast",
  subtitle:
    "Describe the show — topic, length, tone — and I'll set up the segments.",
  icon: (
    <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
      <Sparkles className="size-5" />
    </div>
  ),
};

const PODCAST_EDITOR_WELCOME: WelcomeConfig = {
  title: "Edit your podcast",
  subtitle: "Ask questions about the show or suggest changes.",
};

const BUILDER_COMPOSER: HindsightComposerFeatures = {
  tickerSearch: true,
  placeholder: "Describe your ideal trading analyst…",
};

const EDITOR_COMPOSER: HindsightComposerFeatures = {
  tickerSearch: true,
  placeholder: "Ask a question or suggest strategy changes…",
};

const PODCAST_BUILDER_COMPOSER: HindsightComposerFeatures = {
  placeholder: "What's the show about? How long are episodes? Daily or weekly?",
};

const PODCAST_EDITOR_COMPOSER: HindsightComposerFeatures = {
  placeholder: "Ask a question or suggest a change to the show…",
};

// podcast-segment-run welcome — shown briefly before the agent kicks off.
// Subtitle uses analystName which the run page passes as
// "Podcast Name · Segment Name" so the user knows which segment is running.
const PODCAST_SEGMENT_RUN_COMPOSER: HindsightComposerFeatures = {
  placeholder: "Ask a follow-up about the segment…",
};

// Principal chat (operator co-pilot at /chat) — welcome + composer.
// The page wraps AgentChat in a topSlot that renders the scope chip
// (Portfolio | @AnalystName), so the welcome subtitle stays static.
const PRINCIPAL_WELCOME: WelcomeConfig = {
  title: "Hindsight",
  subtitle:
    "Operator chat — review analysts, runs, monitors, theses; research stocks; place trades when scoped to an analyst.",
};

const PRINCIPAL_COMPOSER: HindsightComposerFeatures = {
  tickerSearch: true,
  slashCommands: true,
  placeholder:
    "Ask about your portfolio, an analyst, a ticker, or a thesis…",
};

// ── Props ─────────────────────────────────────────────────────────────────────

interface AgentChatProps {
  mode: AgentMode;

  // research-run
  runId?: string;
  analystId?: string;
  analystName?: string;
  /** podcast-editor — id of the podcast being edited (passed on body). */
  podcastId?: string;
  autoStart?: boolean;
  /** podcast-segment-run: the single transcript this run produced (mirror of theses for analyst runs). */
  transcript?: TranscriptRowData | null;
  /** research-run: a run that takes no messages (READ_ONLY_RUN_MODES) shows no composer. */
  readOnly?: boolean;
  /** research-run: what the run's model calls were sent (lib/agent/run-requests.ts), behind the header's Context button. */
  requests?: CallView[];
  /** research-run: what its first message carried (the book, or a trigger run's stock), as saved on the run (lib/agent/book-card.ts). */
  shown?: unknown;

  // builder / editor
  currentConfig?: Record<string, unknown>;
  /** Editor: what the analyst holds or watches, for the change list. */
  heldOrWatched?: string[];

  /** Pre-loaded messages for replay (historical runs) */
  messages?: UIMessage[];
  /** research-run: where the calls before `messages` start, when an app's day opened on its latest ones; null when there are none. */
  earlier?: ThreadCursor | null;

  /** Thread composer slot (e.g. QuickReplies) */
  composerSlot?: ReactNode;

  /**
   * Principal-chat scope picker. When provided, the composer renders a
   * "Scope" submenu in the Settings2 dropdown so the user can rebind
   * which analyst writes target. When `current` is non-null, a
   * brand-green-dot chip + analyst name renders at the TOP of the
   * input. When null, no chip — unscoped is the silent default.
   */
  principalScope?: {
    current: { id: string; name: string } | null;
    options: Array<{ id: string; name: string; enabled: boolean }>;
    onChange: (analystId: string | null) => void;
  };

  /** Auto-send initial message (builder/editor) */
  initialPrompt?: string;

  /** A message put in the composer unsent, for the owner to send himself (the chat's ?message=, a suggested chat). */
  initialDraft?: string;

  /**
   * Called when the AI suggests a config — opens the preview panel.
   * The `onConfirm` callback accepts an optional override so the panel
   * can submit a user-edited version of the suggested config.
   */
  onConfigSuggested?: (
    config: AgentConfigData,
    onConfirm: (override?: AgentConfigData) => void,
  ) => void;

  /**
   * Podcast feature — called when the AI suggests a podcast configuration
   * via suggest_podcast_config. The shape is `unknown` here to avoid a
   * hard import on the agent tools file from this UI component; the
   * caller (/podcasts/new client) casts it to SuggestedPodcastConfig.
   */
  onPodcastConfigSuggested?: (config: unknown) => void;

  /** Called when a DB mutation (create/update) starts or finishes */
  onMutatingChange?: (mutating: boolean) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function AgentChat({
  mode,
  runId,
  analystId,
  analystName,
  podcastId,
  autoStart,
  transcript = null,
  readOnly = false,
  requests = [],
  shown = null,
  currentConfig,
  heldOrWatched,
  messages,
  earlier = null,
  composerSlot,
  principalScope,
  initialPrompt,
  initialDraft,
  onConfigSuggested,
  onPodcastConfigSuggested,
  onMutatingChange,
}: AgentChatProps) {
  const api = `/api/agent/${mode}`;

  // Model override — meaningful for research-run and principal. Both
  // expose Claude Sonnet 5.5 and GPT-4o via the composer dropdown; the
  // selection persists per-mode in localStorage.
  const supportsModelSwitch = mode === "research-run" || mode === "principal";
  const defaultModel = MODES[mode].model;
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    if (!supportsModelSwitch) return defaultModel;
    const stored = getStoredModel();
    const valid = RESEARCH_MODEL_OPTIONS.some((o) => o.value === stored);
    return valid ? (stored ?? defaultModel) : defaultModel;
  });

  const handleModelChange = useCallback((value: string) => {
    setSelectedModel(value);
    if (supportsModelSwitch) storeModel(value);
  }, [supportsModelSwitch]);

  // One stable id per mounted chat session, minted client-side.
  //
  // The server previously had no way to recognize a continuing conversation:
  // it only reused a ResearchRun when the client sent back a runId, and it
  // never sent the runId it created. So a fresh chat POSTed with no runId
  // every turn and minted a NEW run per message — one conversation showed up
  // in Recent Chats six times. Keying the run on a client-owned id fixes that
  // without a round-trip, and works for unscoped chats too.
  //
  // A ref, not state: it's read into the transport body and never rendered,
  // so it triggers no re-render and an SSR/client value mismatch is harmless.
  const sessionIdRef = useRef<string | null>(null);
  if (sessionIdRef.current === null) sessionIdRef.current = crypto.randomUUID();

  const body: Record<string, unknown> = {};
  if (runId) body.runId = runId;
  body.chatSessionId = sessionIdRef.current;
  if (analystId) body.analystId = analystId;
  if (podcastId) body.podcastId = podcastId;
  if (currentConfig) body.currentConfig = currentConfig;
  // Only send override when it differs from the mode default
  if (selectedModel !== defaultModel) body.modelOverride = selectedModel;

  // The saved thread, reloaded after the connection dropped mid-answer
  // (useSavedAnswerRecovery). A new key remounts the runtime seeded with it —
  // the same path a resumed chat takes. The session id lives above the
  // remount, so the next turn still writes to the same chat.
  const [recovered, setRecovered] = useState<{ messages: UIMessage[]; key: number } | null>(null);

  // What the run was given: saved on the run (a finished run, a server-side one), or sent first by a live run's stream.
  const [given, setGiven] = useState<unknown>(shown);
  // A page drawn before the run saved it gets it on the next server render.
  useEffect(() => {
    if (shown != null) setGiven(shown);
  }, [shown]);
  const handleData = useCallback((part: { type: string; data: unknown }) => {
    if (part.type === "data-book") setGiven(part.data); // lib/agent/book-card.ts, SHOWN_PART
  }, []);
  const handleRecovered = useCallback((saved: UIMessage[]) => {
    setRecovered((prev) => ({ messages: saved, key: (prev?.key ?? 0) + 1 }));
  }, []);

  return (
    <ChatRuntime
      key={recovered?.key ?? 0}
      api={api}
      body={body}
      messages={recovered?.messages ?? messages}
      onData={handleData}
    >
      <AgentChatInner
        mode={mode}
        runId={runId}
        chatSessionId={sessionIdRef.current}
        onRecovered={handleRecovered}
        analystId={analystId}
        analystName={analystName}
        // A reloaded chat already has its opening message — never send it again.
        autoStart={recovered ? false : autoStart}
        transcript={transcript}
        readOnly={readOnly}
        requests={requests}
        given={given}
        earlier={earlier}
        currentConfig={currentConfig}
        heldOrWatched={heldOrWatched}
        composerSlot={composerSlot}
        principalScope={principalScope}
        initialPrompt={recovered ? undefined : initialPrompt}
        initialDraft={recovered ? undefined : initialDraft}
        onConfigSuggested={onConfigSuggested}
        onPodcastConfigSuggested={onPodcastConfigSuggested}
        onMutatingChange={onMutatingChange}
        selectedModel={selectedModel}
        onModelChange={handleModelChange}
      />
    </ChatRuntime>
  );
}

// ── What the run was given, at the top of its page ───────────────────────────

/** The book (or the one stock) a run's first message carried, drawn as get_stocks' read is: no tool call, no step. */
function GivenTable({ given }: { given: unknown }) {
  if (given == null) return null;
  const result = normalizeToolResult("get_stocks", given);
  if (!result.ok) return null;
  const parts = [{ type: "tool-call", toolName: "get_stocks", toolCallId: "book", result: given }];
  return <ThesisCardRenderer toolName="get_stocks" toolCallId="book" result={result} loading={false} parts={parts} given />;
}

/** The control above an app's day that adds the calls before the ones shown. */
function EarlierCalls({ status, onLoad }: { status: ReturnType<typeof useEarlierCalls>["status"]; onLoad: (e: React.MouseEvent) => void }) {
  return (
    <div className="flex flex-col items-center gap-2 pb-3">
      {status === "error" && <p className="text-sm text-muted-foreground">The earlier calls didn&apos;t load.</p>}
      <Button variant="ghost" size="sm" onClick={onLoad} disabled={status === "loading"}>
        {status === "loading" && <Spinner />}
        {status === "error" ? "Try again" : "Earlier calls"}
      </Button>
    </div>
  );
}

// ── Inner component (inside ChatRuntime — can use thread hooks) ───────────────

interface InnerProps {
  mode: AgentMode;
  runId?: string;
  chatSessionId: string | null;
  onRecovered: (messages: UIMessage[]) => void;
  analystId?: string;
  analystName?: string;
  autoStart?: boolean;
  transcript: TranscriptRowData | null;
  readOnly: boolean;
  requests: CallView[];
  given: unknown;
  earlier: ThreadCursor | null;
  currentConfig?: Record<string, unknown>;
  heldOrWatched?: string[];
  composerSlot?: ReactNode;
  principalScope?: AgentChatProps["principalScope"];
  initialPrompt?: string;
  initialDraft?: string;
  onConfigSuggested?: (
    config: AgentConfigData,
    onConfirm: (override?: AgentConfigData) => void,
  ) => void;
  onPodcastConfigSuggested?: (config: unknown) => void;
  onMutatingChange?: (mutating: boolean) => void;
  selectedModel?: string;
  onModelChange?: (value: string) => void;
}

function AgentChatInner({
  mode,
  runId,
  chatSessionId,
  onRecovered,
  analystId,
  analystName,
  autoStart,
  transcript,
  readOnly,
  requests,
  given,
  earlier,
  currentConfig,
  heldOrWatched,
  composerSlot,
  principalScope,
  initialPrompt,
  initialDraft,
  onConfigSuggested,
  onPodcastConfigSuggested,
  onMutatingChange,
  selectedModel,
  onModelChange,
}: InnerProps) {
  const router = useRouter();
  const [isMutating, startMutating] = useTransition();
  // research-run: the Context panel (what the run's latest model call was sent).
  const [contextOpen, setContextOpen] = useState(false);

  // research-run: auto-send "Run" to kick off the agent
  useAutoSend({ message: autoStart ? "Run" : initialPrompt, delay: autoStart ? 500 : 300 });
  // The chat opened with a message in its box: put there, not sent.
  useComposerDraft(initialDraft);

  // Principal chat saves every turn by chatSessionId, so a dropped
  // connection can be recovered from the saved thread.
  useSavedAnswerRecovery({
    enabled: mode === "principal",
    runId,
    chatSessionId,
    onRecovered,
  });

  const earlierCalls = useEarlierCalls(runId, earlier);

  const handleConfirmConfig = useCallback(
    (config: AgentConfigData) => {
      onMutatingChange?.(true);
      startMutating(async () => {
        try {
          if (mode === "builder") {
            const result = await createAnalystFromBuilder(toCreateInput(config));
            toast.success(`Analyst "${config.name}" created`);
            router.push(`/analysts/${result.id}`);
          } else {
            await updateAnalystFromBuilder(analystId!, toApplyInput(config));
            router.push(`/analysts/${analystId}`);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Unknown error";
          console.error(`Failed to ${mode === "builder" ? "create" : "update"} analyst:`, err);
          toast.error(`Failed: ${msg}`);
        } finally {
          onMutatingChange?.(false);
        }
      });
    },
    [mode, analystId, router, onMutatingChange],
  );

  const handleConfigSuggested = useCallback(
    (config: AgentConfigData) => {
      if (onConfigSuggested) {
        onConfigSuggested(config, (override) =>
          handleConfirmConfig(override ?? config),
        );
      }
    },
    [onConfigSuggested, handleConfirmConfig],
  );

  const callbacks = useMemo(
    () => ({
      // Only the builder and the editor have an analyst to save to; a draft replayed on any other chat's page has no button.
      onConfirmConfig: mode === "builder" || mode === "editor" ? handleConfirmConfig : undefined,
      onConfigSuggested: onConfigSuggested ? handleConfigSuggested : undefined,
      onPodcastConfigSuggested:
        mode === "podcast-builder" || mode === "podcast-editor"
          ? onPodcastConfigSuggested
          : undefined,
      isCreating: isMutating,
      confirmLabel: mode === "builder" ? "Create Analyst" : "Apply Changes",
      confirmingLabel: mode === "builder" ? "Creating..." : "Applying...",
      currentConfig: mode === "editor" ? currentConfig : undefined,
      heldOrWatched: mode === "editor" ? heldOrWatched : undefined,
    }),
    [handleConfirmConfig, handleConfigSuggested, onConfigSuggested, onPodcastConfigSuggested, isMutating, mode, currentConfig, heldOrWatched],
  );

  // ── research-run: the chat alone ──────────────────────────────────────────
  // No tab bar. The header's buttons sit at the right, where the tabs' row was.

  if (mode === "research-run") {
    const isFollowupMode = !autoStart;
    // The Context panel opens beside the conversation and pushes it left. Its
    // button floats over the thread with no background, as on /chat, so the
    // chat scrolls under it instead of being cut off by a row.
    return (
      <div className="flex h-full">
        <div className="relative flex min-w-0 flex-1 flex-col">
          {requests.length > 0 && (
            <div className="absolute right-0 top-4 z-10 px-4">
              <Button variant={contextOpen ? "secondary" : "ghost"} size="sm" onClick={() => setContextOpen((o) => !o)}>
                <PanelRightOpen /> Context
              </Button>
            </div>
          )}
          <div className="flex-1 min-h-0 flex flex-col">
            <Thread
              topSlot={
                <>
                  <GivenTable given={given} />
                  {earlierCalls.more && <EarlierCalls status={earlierCalls.status} onLoad={earlierCalls.load} />}
                </>
              }
              welcomeConfig={{
                title: analystName ?? "Research Agent",
                subtitle: readOnly
                  ? "Read only"
                  : isFollowupMode
                    ? "Run complete — ask follow-up questions or place trades"
                    : "Autonomous research agent",
              }}
              composerSlot={
                readOnly ? (
                  <p className="px-4 py-3 text-center text-sm text-muted-foreground">This run takes no messages.</p>
                ) : composerSlot ?? (
                  <HindsightComposer
                    features={{
                      placeholder: isFollowupMode
                        ? "Ask about the run, research a ticker, or place a trade…"
                        : "Ask a follow-up question…",
                      tickerSearch: true,
                      slashCommands: true,
                      modelLabel: RESEARCH_MODEL_OPTIONS.find((o) => o.value === selectedModel)?.label ?? selectedModel ?? "GPT-4o",
                      modelOptions: RESEARCH_MODEL_OPTIONS,
                      onModelChange,
                    }}
                  />
                )
              }
            />
          </div>
        </div>
        <RunContext calls={requests} open={contextOpen} onOpenChange={setContextOpen} />
      </div>
    );
  }

  // ── podcast-segment-run: tabbed layout (Chat | Transcript) ──────────────
  // A segment run produces exactly ONE transcript, its output, so the
  // Transcript tab shows the full TranscriptCard with click-to-expand sheet.
  if (mode === "podcast-segment-run") {
    const isFollowupMode = !autoStart;
    // No class on a shadcn part: the tabs take the full height from a plain grid box, a plain column inside them holds
    // the tab list over the panels, and each panel's contents sit in a box laid over it, so a long thread scrolls
    // inside the panel instead of growing the page.
    return (
      <div className="grid h-full">
        <Tabs defaultValue={0}>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="shrink-0 px-4 pt-2 flex items-center">
              <TabsList>
                <TabsTrigger value={0}>Chat</TabsTrigger>
                <TabsTrigger value={1}>Transcript</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value={0}>
              <div className="relative h-full">
                <div className="absolute inset-0 flex flex-col">
                  <Thread
                    welcomeConfig={{
                      title: analystName ?? "Segment Run",
                      subtitle: isFollowupMode
                        ? "Run complete — ask a follow-up about this segment"
                        : "Researching this segment and writing the transcript",
                    }}
                    composerFeatures={PODCAST_SEGMENT_RUN_COMPOSER}
                    composerSlot={composerSlot}
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value={1}>
              <div className="relative h-full">
                <div className="absolute inset-0 overflow-y-auto">
                  {transcript ? (
                    <div className="mx-auto w-full max-w-2xl px-4 py-6 space-y-2">
                      <TranscriptRow transcript={transcript} />
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                      <p className="text-sm">No transcript yet</p>
                      <p className="text-xs mt-1">
                        The transcript appears here once the agent calls write_segment_transcript.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>
          </div>
        </Tabs>
      </div>
    );
  }

  // ── principal: scope picker lives in the Settings2 dropdown; the
  // brand-green-dot chip renders at the top of the input ONLY when an
  // analyst is currently pinned. Unscoped = silent.
  if (mode === "principal") {
    const current = principalScope?.current ?? null;
    const principalComposer: HindsightComposerFeatures = {
      ...PRINCIPAL_COMPOSER,
      placeholder: current
        ? `Ask about ${current.name} — review theses, monitors, runs; place trades…`
        : PRINCIPAL_COMPOSER.placeholder,
      modelLabel:
        RESEARCH_MODEL_OPTIONS.find((o) => o.value === selectedModel)?.label ??
        selectedModel ??
        "Claude Sonnet 5.5",
      modelOptions: RESEARCH_MODEL_OPTIONS,
      onModelChange,
      // Muted, dismissible chip. Standard pill: small dot + analyst name
      // + X to unscope. No styling that competes with the input itself.
      contextChip: current ? (
        <div className="inline-flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground">
          <span aria-hidden className="size-1.5 rounded-full bg-muted-foreground/70" />
          <span>{current.name}</span>
          <button
            type="button"
            aria-label={`Unscope ${current.name}`}
            onClick={() => principalScope?.onChange(null)}
            className="ml-0.5 -mr-0.5 inline-flex size-3.5 items-center justify-center rounded-full text-muted-foreground/70 hover:bg-background hover:text-foreground transition-colors"
          >
            <X className="size-3" />
          </button>
        </div>
      ) : undefined,
      analystScope: principalScope,
    };
    return (
      <Thread
        welcomeConfig={{
          title: current?.name ?? PRINCIPAL_WELCOME.title,
          subtitle: current
            ? `Scoped to ${current.name} — full read + write authority on this analyst.`
            : PRINCIPAL_WELCOME.subtitle,
          icon: PRINCIPAL_WELCOME.icon,
        }}
        composerFeatures={principalComposer}
        composerSlot={composerSlot}
      />
    );
  }

  // ── builder / editor / podcast-builder / podcast-editor: config chat ──────

  const welcomeConfig =
    mode === "builder"
      ? BUILDER_WELCOME
      : mode === "podcast-builder"
        ? PODCAST_BUILDER_WELCOME
        : mode === "podcast-editor"
          ? PODCAST_EDITOR_WELCOME
          : EDITOR_WELCOME;
  const composerFeatures =
    mode === "builder"
      ? BUILDER_COMPOSER
      : mode === "podcast-builder"
        ? PODCAST_BUILDER_COMPOSER
        : mode === "podcast-editor"
          ? PODCAST_EDITOR_COMPOSER
          : EDITOR_COMPOSER;

  return (
    <ToolUICallbacksProvider value={callbacks}>
      <Thread
        welcomeConfig={welcomeConfig}
        composerFeatures={composerFeatures}
        composerSlot={composerSlot}
      />
    </ToolUICallbacksProvider>
  );
}
