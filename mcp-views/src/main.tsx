/** The view's entry inside ChatGPT or Claude: the MCP Apps handshake, then the drawing. */
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { useApp, type App, type McpUiHostContext } from "@modelcontextprotocol/ext-apps/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { StockTable } from "@/lib/agent/stock-table";
import { RESULT_KEY, type ViewPayload } from "../contract";
import { HostContext, type ViewHost } from "./host";
import { openLink, openLinksWith } from "./links";
import { View, type ViewProps } from "./View";
import "./styles.css";

type Result = { _meta?: Record<string, unknown>; isError?: boolean; content?: ReadonlyArray<{ type: string }> };

const payloadOf = (r: Result) => (r._meta?.[RESULT_KEY] as ViewPayload | undefined) ?? null;

function wordsOf(r: Result): string {
  return (r.content ?? []).map((c) => (c.type === "text" ? (c as { text?: string }).text : "")).filter(Boolean).join("\n");
}

function Root() {
  const [shown, setShown] = useState<ViewProps>({ payload: null, state: "waiting" });
  const [args, setArgs] = useState<Record<string, unknown>>({});
  const [context, setContext] = useState<McpUiHostContext>({});

  const { app, isConnected, error } = useApp({
    appInfo: { name: "hindsight", version: "1.0.0" },
    capabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    onAppCreated: (created: App) => {
      created.addEventListener("toolinput", (p) => setArgs(p.arguments ?? {}));
      created.addEventListener("toolresult", (r) => {
        const payload = payloadOf(r);
        setShown(!payload && r.isError ? { payload: null, state: "failed", error: wordsOf(r) } : { payload, state: "done" });
      });
      created.addEventListener("toolcancelled", () => setShown({ payload: null, state: "cancelled" }));
      created.addEventListener("hostcontextchanged", (c) => setContext((was) => ({ ...was, ...c })));
    },
  });

  useEffect(() => {
    if (!app || !isConnected) return;
    setContext((was) => ({ ...app.getHostContext(), ...was }));
    openLinksWith((url) => void app.openLink({ url }).catch(() => {}));
  }, [app, isConnected]);

  const theme = context.theme;
  useEffect(() => {
    const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }, [theme]);

  // A sandboxed frame can't open a page itself: every link's click goes to the host.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!link) return;
      e.preventDefault();
      openLink(link.getAttribute("href")!);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const offered = context.availableDisplayModes?.includes("fullscreen") ?? false;
  const mode = context.displayMode;
  const host = useMemo<ViewHost>(
    () => ({
      fullscreen: mode === "fullscreen" ? "on" : offered && app ? "offered" : "none",
      setFullscreen: (on) =>
        void app
          ?.requestDisplayMode({ mode: on ? "fullscreen" : "inline" })
          .then((r) => setContext((was) => ({ ...was, displayMode: r.mode })))
          .catch(() => {}),
      readThesis:
        app && isConnected && app.getHostCapabilities()?.serverTools
          ? async (id) => {
              const read = payloadOf(await app.callServerTool({ name: "get_stocks", arguments: { ids: [id], detail: "full" } }));
              const data = read?.result.ok ? (read.result.data as { stocks?: StockTable }) : null;
              return data?.stocks?.rows?.find((r) => r.id === id) ?? null;
            }
          : null,
    }),
    [app, isConnected, mode, offered],
  );

  return (
    <HostContext.Provider value={host}>
      <TooltipProvider>
        <View {...(error ? { payload: null, state: "failed" as const, error: "This view couldn't connect to the chat. The answer is in the chat in words." } : shown)} args={args} />
      </TooltipProvider>
    </HostContext.Provider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
