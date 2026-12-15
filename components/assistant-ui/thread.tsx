"use client";

import {
  UserMessageAttachments,
} from "@/components/assistant-ui/attachment";
import { CitedMarkdownText } from "@/components/assistant-ui/cited-markdown-text";
import { ToolFallback } from "@/components/assistant-ui/tool-fallback";
import { ToolCallGroup } from "@/components/agent/ToolCallGroup";
import { ToolDedupeProvider } from "@/components/agent/tool-dedupe-context";
import { TooltipIconButton } from "@/components/assistant-ui/tooltip-icon-button";
import {
  SourcesProvider,
  extractSourcesFromParts,
} from "@/components/assistant-ui/message-sources-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ActionBarPrimitive,
  AuiIf,
  BranchPickerPrimitive,
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePrimitive,
  SuggestionPrimitive,
  ThreadPrimitive,
  useMessage,
  getExternalStoreMessages,
  useMessagePartReasoning,
  useThread,
} from "@assistant-ui/react";
import { Reasoning } from "@/components/agent/Reasoning";
import {
  ArrowDownIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  RefreshCwIcon,
} from "lucide-react";
import { createContext, type FC, useContext, useMemo, useRef } from "react";

import {
  HindsightComposer,
  type HindsightComposerFeatures,
} from "@/components/assistant-ui/hindsight-composer";

export interface WelcomeConfig {
  /** Main heading */
  title: string;
  /** Subtitle / description */
  subtitle: string;
  /** Optional icon to render above the title */
  icon?: React.ReactNode;
}

export interface ThreadProps {
  /** Render a custom composer instead of the default one */
  composerSlot?: React.ReactNode;
  /** Configure the HindsightComposer features */
  composerFeatures?: HindsightComposerFeatures;
  /** @deprecated Use composerFeatures instead. Enables slash commands + ticker search. */
  richComposer?: boolean;
  /** Hide the welcome message */
  hideWelcome?: boolean;
  /** Customize the welcome message (title, subtitle, icon) */
  welcomeConfig?: WelcomeConfig;
  /** Drawn above the messages, live and on replay: what a run was given (its book). */
  topSlot?: React.ReactNode;
}

export const Thread: FC<ThreadProps> = ({
  composerSlot,
  composerFeatures,
  richComposer = false,
  hideWelcome = false,
  welcomeConfig,
  topSlot,
}) => {
  // Merge richComposer flag into features for backwards compat
  const mergedFeatures: HindsightComposerFeatures = richComposer
    ? { slashCommands: true, tickerSearch: true, ...composerFeatures }
    : { ...composerFeatures };

  const ComposerComponent = composerSlot ?? (
    <HindsightComposer features={mergedFeatures} />
  );

  return (
    <ToolDedupeProvider>
    <LoadedAtProvider>
    <ThreadPrimitive.Root
      // No bg here on purpose — inherit the app shell (bg-sidebar in light,
      // bg-background in dark, set on <main> in app/(root)/layout.tsx). Hard-
      // coding bg-background painted every chat surface white over the muted
      // shell, so the top nav read as a different color than the page on
      // /chat, /runs/[id], analyst chat and podcast alike.
      className="aui-root aui-thread-root @container flex h-full flex-col"
      style={{
        ["--thread-max-width" as string]: "48rem",
      }}
    >
      <ThreadPrimitive.Viewport
        turnAnchor="top"
        className="aui-thread-viewport relative flex flex-1 flex-col overflow-x-auto overflow-y-scroll scroll-smooth px-4 pt-4"
      >
        {!hideWelcome && (
          <AuiIf condition={(s) => s.thread.isEmpty}>
            <ThreadWelcome config={welcomeConfig} />
          </AuiIf>
        )}

        {/* The first message's own top padding is the gap under the slot; the slot gives that much back. */}
        {topSlot ? <div className="mx-auto -mb-3 w-full max-w-(--thread-max-width)">{topSlot}</div> : null}

        <ThreadPrimitive.Messages
          components={{
            UserMessage,
            EditComposer,
            AssistantMessage,
          }}
        />

        {/* Must be a SOLID color — it masks messages scrolling under the
            sticky composer, so bg-inherit/transparent would let them bleed
            through. Mirrors the shell pair from app/(root)/layout.tsx; keep
            the two in sync or the mask reads as a slab in a different color. */}
        <ThreadPrimitive.ViewportFooter className="aui-thread-viewport-footer sticky bottom-0 mx-auto mt-auto flex w-full max-w-[56rem] flex-col gap-4 overflow-visible rounded-t-3xl bg-sidebar dark:bg-background pb-4 md:pb-6">
          <ThreadScrollToBottom />
          {ComposerComponent}
        </ThreadPrimitive.ViewportFooter>
      </ThreadPrimitive.Viewport>
    </ThreadPrimitive.Root>
    </LoadedAtProvider>
    </ToolDedupeProvider>
  );
};

const ThreadScrollToBottom: FC = () => {
  return (
    <ThreadPrimitive.ScrollToBottom asChild>
      <TooltipIconButton
        tooltip="Scroll to bottom"
        variant="outline"
        className="aui-thread-scroll-to-bottom absolute -top-12 z-10 self-center rounded-full p-4 disabled:invisible dark:bg-background dark:hover:bg-accent"
      >
        <ArrowDownIcon />
      </TooltipIconButton>
    </ThreadPrimitive.ScrollToBottom>
  );
};

const ThreadWelcome: FC<{ config?: WelcomeConfig }> = ({ config }) => {
  return (
    <div className="aui-thread-welcome-root mx-auto my-auto flex w-full max-w-(--thread-max-width) grow flex-col">
      <div className="aui-thread-welcome-center flex w-full grow flex-col items-center justify-center">
        <div className="aui-thread-welcome-message flex size-full flex-col justify-center px-4">
          {config?.icon && (
            <div className="fade-in slide-in-from-bottom-1 animate-in fill-mode-both mb-3 duration-200">
              {config.icon}
            </div>
          )}
          <h1 className="aui-thread-welcome-message-inner fade-in slide-in-from-bottom-1 animate-in fill-mode-both font-semibold text-2xl duration-200">
            {config?.title ?? "Hello there!"}
          </h1>
          <p className="aui-thread-welcome-message-inner fade-in slide-in-from-bottom-1 animate-in fill-mode-both text-muted-foreground text-xl delay-75 duration-200">
            {config?.subtitle ?? "How can I help you today?"}
          </p>
        </div>
      </div>
      <ThreadSuggestions />
    </div>
  );
};

const ThreadSuggestions: FC = () => {
  return (
    <div className="aui-thread-welcome-suggestions grid w-full @md:grid-cols-2 gap-2 pb-4">
      <ThreadPrimitive.Suggestions
        components={{
          Suggestion: ThreadSuggestionItem,
        }}
      />
    </div>
  );
};

const ThreadSuggestionItem: FC = () => {
  return (
    <div className="aui-thread-welcome-suggestion-display fade-in slide-in-from-bottom-2 @md:nth-[n+3]:block nth-[n+3]:hidden animate-in fill-mode-both duration-200">
      <SuggestionPrimitive.Trigger send asChild>
        <Button
          variant="ghost"
          className="aui-thread-welcome-suggestion h-auto w-full @md:flex-col flex-wrap items-start justify-start gap-1 rounded-2xl border px-4 py-3 text-left text-sm transition-colors hover:bg-muted"
        >
          <span className="aui-thread-welcome-suggestion-text-1 font-medium">
            <SuggestionPrimitive.Title />
          </span>
          <span className="aui-thread-welcome-suggestion-text-2 text-muted-foreground">
            <SuggestionPrimitive.Description />
          </span>
        </Button>
      </SuggestionPrimitive.Trigger>
    </div>
  );
};

// Old Composer and ComposerAction removed — replaced by HindsightComposer

const MessageError: FC = () => {
  return (
    <MessagePrimitive.Error>
      <ErrorPrimitive.Root className="aui-message-error-root mt-2 rounded-md border border-destructive bg-destructive/10 p-3 text-destructive text-sm dark:bg-destructive/5 dark:text-red-200">
        <ErrorPrimitive.Message className="aui-message-error-message line-clamp-2" />
      </ErrorPrimitive.Root>
    </MessagePrimitive.Error>
  );
};

const ReasoningPart: FC = () => {
  const { text, status } = useMessagePartReasoning();
  return <Reasoning isStreaming={status.type === "running"}>{text}</Reasoning>;
};

const AssistantMessage: FC = () => {
  // Extract _sources from all tool-call results in this message
  const content = useMessage((m) => m.content);
  // Is the message running with nothing to show yet? The breathing dot in
  // globals.css hangs off `.aui-md`, the markdown element, which does not
  // exist until the first text token — so the seconds a model spends thinking
  // before its first word or tool call rendered as an empty screen. Any part
  // arriving (text, reasoning, a tool call) ends it.
  const waiting = useMessage((m) => {
    const status = (m as { status?: { type?: string } }).status;
    if (status?.type !== "running") return false;
    const parts = (m.content ?? []) as ReadonlyArray<{ type: string; text?: string }>;
    return parts.every((p) => p.type === "text" && !(p.text ?? "").trim());
  });
  const sources = useMemo(
    () =>
      extractSourcesFromParts(
        (content ?? []) as unknown as Array<{ type: string; result?: unknown }>,
      ),
    [content],
  );

  return (
    <MessagePrimitive.Root
      className="aui-assistant-message-root fade-in slide-in-from-bottom-1 relative mx-auto w-full max-w-(--thread-max-width) animate-in py-3 duration-150 group"
      data-role="assistant"
    >
      <div>
        <div className="min-w-0 flex-1">
          <div className="aui-assistant-message-content wrap-break-word text-foreground text-message">
            {waiting && (
              <span
                role="status"
                aria-label="Working"
                className="aui-thinking-pending"
              />
            )}
            <SourcesProvider sources={sources}>
              <MessagePrimitive.Parts
                components={{
                  Text: CitedMarkdownText,
                  Reasoning: ReasoningPart,
                  tools: { Fallback: ToolFallback },
                  ToolGroup: ToolCallGroup,
                }}
              />
            </SourcesProvider>
            <MessageError />
          </div>

          <div className="aui-assistant-message-footer mt-1 flex min-h-7 items-center gap-2">
            {/* The time shows on hover, with the copy buttons. */}
            <div className="flex items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100">
              <MessageTime />
              <BranchPicker />
              <AssistantActionBar />
            </div>
          </div>
        </div>
      </div>
    </MessagePrimitive.Root>
  );
};

/** When the thread's messages first appeared on this page (its load, or a fresh chat's first message); null before. */
const LoadedAtContext = createContext<{ current: number | null }>({ current: null });

/** Keeps when the thread's messages first appeared, so a message made then is known as loaded, not said then. */
const LoadedAtProvider: FC<{ children: React.ReactNode }> = ({ children }) => {
  const loadedAt = useRef<number | null>(null);
  const any = useThread((t) => t.messages.length > 0);
  if (any && loadedAt.current == null) loadedAt.current = Date.now();
  return <LoadedAtContext.Provider value={loadedAt}>{children}</LoadedAtContext.Provider>;
};

/**
 * When a message was said: its saved time (`metadata.createdAt`: stamped when the person's message arrives and
 * when an answer begins, run-thread.ts), or for one that arrived while the page was open, when it arrived. A
 * message the page loaded without a saved time shows none. Today's shows its time of day; another day's shows
 * its day too.
 */
const MessageTime: FC<{ className?: string }> = ({ className }) => {
  const loadedAt = useContext(LoadedAtContext);
  const at = useMessage((m) => {
    // assistant-ui keeps only `metadata.custom` of a message it loads, so a saved time is read from the message as sent.
    const sent = getExternalStoreMessages<{ metadata?: { createdAt?: unknown } }>(m as never)[0];
    const saved = sent?.metadata?.createdAt ?? (m.metadata as { createdAt?: unknown } | undefined)?.createdAt;
    if (typeof saved === "string") return new Date(saved).getTime();
    const made = m.createdAt instanceof Date ? m.createdAt.getTime() : null;
    return made != null && loadedAt.current != null && made > loadedAt.current + 3_000 ? made : null;
  });
  if (at == null || Number.isNaN(at)) return null;
  const date = new Date(at);
  const today = new Date().toDateString() === date.toDateString();
  const text = today
    ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <time dateTime={date.toISOString()} className={cn("text-xs text-muted-foreground tabular-nums", className)}>
      {text}
    </time>
  );
};

const AssistantActionBar: FC = () => {
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      className="aui-assistant-action-bar-root col-start-3 row-start-2 -ml-1 flex gap-1 text-muted-foreground"
    >
      <ActionBarPrimitive.Copy asChild>
        <TooltipIconButton tooltip="Copy">
          <AuiIf condition={(s) => s.message.isCopied}>
            <CheckIcon />
          </AuiIf>
          <AuiIf condition={(s) => !s.message.isCopied}>
            <CopyIcon />
          </AuiIf>
        </TooltipIconButton>
      </ActionBarPrimitive.Copy>
      <ActionBarPrimitive.Reload asChild>
        <TooltipIconButton tooltip="Refresh">
          <RefreshCwIcon />
        </TooltipIconButton>
      </ActionBarPrimitive.Reload>
      <ActionBarPrimitive.ExportMarkdown asChild>
        <TooltipIconButton tooltip="Export as Markdown">
          <DownloadIcon />
        </TooltipIconButton>
      </ActionBarPrimitive.ExportMarkdown>
    </ActionBarPrimitive.Root>
  );
};

const UserMessage: FC = () => {
  return (
    <MessagePrimitive.Root
      className="aui-user-message-root fade-in slide-in-from-bottom-1 mx-auto grid w-full max-w-(--thread-max-width) animate-in auto-rows-auto grid-cols-[minmax(72px,1fr)_auto] content-start gap-y-2 px-2 py-3 duration-150 [&:where(>*)]:col-start-2 group"
      data-role="user"
    >
      <UserMessageAttachments />

      <div className="aui-user-message-content-wrapper relative col-start-2 min-w-0">
        <div className="aui-user-message-content wrap-break-word rounded-2xl bg-muted px-4 py-2.5 text-foreground text-message">
          <MessagePrimitive.Parts />
        </div>
      </div>

      <div className="col-span-full col-start-1 row-start-3 flex items-center justify-end gap-2 opacity-0 transition-opacity group-hover:opacity-100">
        <BranchPicker className="aui-user-branch-picker -mr-1" />
        <MessageTime />
      </div>
    </MessagePrimitive.Root>
  );
};


const EditComposer: FC = () => {
  return (
    <MessagePrimitive.Root className="aui-edit-composer-wrapper mx-auto flex w-full max-w-(--thread-max-width) flex-col px-2 py-3">
      <ComposerPrimitive.Root className="aui-edit-composer-root ml-auto flex w-full max-w-[85%] flex-col rounded-2xl bg-muted">
        <ComposerPrimitive.Input
          className="aui-edit-composer-input min-h-14 w-full resize-none bg-transparent p-4 text-foreground text-base md:text-sm outline-none"
          autoFocus
        />
        <div className="aui-edit-composer-footer mx-3 mb-3 flex items-center gap-2 self-end">
          <ComposerPrimitive.Cancel asChild>
            <Button variant="ghost" size="sm">
              Cancel
            </Button>
          </ComposerPrimitive.Cancel>
          <ComposerPrimitive.Send asChild>
            <Button size="sm">
              Update
            </Button>
          </ComposerPrimitive.Send>
        </div>
      </ComposerPrimitive.Root>
    </MessagePrimitive.Root>
  );
};

const BranchPicker: FC<BranchPickerPrimitive.Root.Props> = ({
  className,
  ...rest
}) => {
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      className={cn(
        "aui-branch-picker-root mr-2 -ml-2 inline-flex items-center text-muted-foreground text-xs",
        className,
      )}
      {...rest}
    >
      <BranchPickerPrimitive.Previous asChild>
        <TooltipIconButton tooltip="Previous">
          <ChevronLeftIcon />
        </TooltipIconButton>
      </BranchPickerPrimitive.Previous>
      <span className="aui-branch-picker-state font-medium">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <BranchPickerPrimitive.Next asChild>
        <TooltipIconButton tooltip="Next">
          <ChevronRightIcon />
        </TooltipIconButton>
      </BranchPickerPrimitive.Next>
    </BranchPickerPrimitive.Root>
  );
};
