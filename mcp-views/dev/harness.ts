/**
 * A stand-in for ChatGPT and Claude: each fixture in the built view, in a sandboxed frame under the CSP the server asks
 * for, through the SDK's own host side. Build the view, then `npx vite --config mcp-views/vite.config.ts` and open
 * /dev/index.html (?theme=dark, ?only=theses, ?plain for a host with no full screen and no tool calls). Restart it
 * after a rebuild: Vite doesn't watch its own output.
 */
import { AppBridge, PostMessageTransport, type McpUiHostContext } from "@modelcontextprotocol/ext-apps/app-bridge";
import type { ToolResult } from "@/lib/agent/tool-result";
import { RESULT_KEY, SAVE_ANALYST, VIEW_RESOURCE_DOMAINS, type SaveAnalystInput, type ViewPayload } from "../contract";
import built from "../dist/index.html?raw";
import { FIXTURES, type Fixture } from "./fixtures";

const query = new URLSearchParams(location.search);
const theme = query.get("theme") === "dark" ? "dark" : "light";
const plain = query.has("plain");
document.body.classList.toggle("dark", theme === "dark");

const csp = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: ${VIEW_RESOURCE_DOMAINS.join(" ")}; connect-src 'none'`;
const html = built.replaceAll("__HINDSIGHT_ORIGIN__", "https://hindsight-stocks.vercel.app").replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${csp}">`);

const answer = (payload: ViewPayload) => ({ content: [{ type: "text" as const, text: "The answer in words." }], _meta: { [RESULT_KEY]: payload } });

/** What the server answers a click with (lib/mcp/analysts.ts). */
const saved = (sealed: string): ToolResult =>
  sealed === "sealed-used"
    ? { ok: false, error: "This draft was already used: check the analyst in Hindsight, and draft again if it isn't saved.", retryable: false, sources: [] }
    : { ok: true, ui: "tool-ui", summary: sealed === "sealed-new" ? 'Analyst "Drift Hunter" created.' : 'Changes to "Drift Hunter" applied.', data: { analyst_id: "a1", items: [] }, sources: [] };

function show(name: string, { args = {}, ...payload }: Fixture) {
  const label = document.body.appendChild(document.createElement("div"));
  label.textContent = name;
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.setAttribute("sandbox", "allow-scripts");

  const context: McpUiHostContext = { theme, displayMode: "inline", ...(plain ? {} : { availableDisplayModes: ["inline", "fullscreen"] }) };
  const bridge = new AppBridge(null, { name: "harness", version: "1.0.0" }, { openLinks: {}, ...(plain ? {} : { serverTools: {} }) }, { hostContext: context });
  bridge.oninitialized = () => {
    void bridge.sendToolInput({ arguments: args });
    void bridge.sendToolResult(answer(payload));
  };
  bridge.onsizechange = ({ height }) => {
    if (height) frame.style.height = `${height}px`;
  };
  bridge.onopenlink = async ({ url }) => {
    label.textContent = `${name}: opened ${url}`;
    return {};
  };
  bridge.onrequestdisplaymode = async ({ mode }) => {
    const next = mode === "fullscreen" && !plain ? "fullscreen" : "inline";
    frame.classList.toggle("full", next === "fullscreen");
    bridge.setHostContext({ ...context, displayMode: next });
    return { mode: next };
  };
  bridge.oncalltool = async ({ name: tool, arguments: asked }) => {
    label.textContent = `${name}: called ${tool} ${JSON.stringify(asked)}`;
    if (tool === SAVE_ANALYST) return answer({ tool, result: saved((asked as unknown as SaveAnalystInput).sealed) });
    return answer(FIXTURES.thesis);
  };
  void bridge.connect(new PostMessageTransport(frame.contentWindow!, frame.contentWindow!)).then(() => {
    frame.srcdoc = html;
  });
}

for (const [name, fixture] of Object.entries(FIXTURES)) if (!query.get("only") || query.get("only") === name) show(name, fixture);
