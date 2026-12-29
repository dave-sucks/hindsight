/**
 * The in-chat view as the MCP server serves it: one resource with its address, its HTML and what the host must allow.
 * The HTML is built by `npm run build:views` (mcp-views/vite.config.ts) before every deploy, never committed.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { VIEW_RESOURCE_DOMAINS } from "./contract";

export const VIEW_FILE = "mcp-views/dist/index.html";
/** The extension an app names when it draws views (MCP Apps). */
export const VIEW_EXTENSION = "io.modelcontextprotocol/ui";
export const VIEW_MIME_TYPE = "text/html;profile=mcp-app";

const ORIGIN_SLOT = "__HINDSIGHT_ORIGIN__";

/** Where the view's links open: this app's own address. */
export function hindsightOrigin(env: Record<string, string | undefined> = process.env): string {
  const set = env.NEXT_PUBLIC_APP_URL ?? env.VERCEL_PROJECT_PRODUCTION_URL ?? "hindsight-stocks.vercel.app";
  return new URL(set.includes("://") ? set : `https://${set}`).origin;
}

/** The address of any build of the view, this one's or one before it. */
export const VIEW_ADDRESSES = "ui://hindsight/view-{build}.html";

export interface ViewResource {
  /** The resource's address, `ui://hindsight/view-<hash>.html`: a new build is a new address, so no host serves an old copy. */
  uri: string;
  html: string;
  mimeType: typeof VIEW_MIME_TYPE;
  _meta: {
    ui: {
      csp: { connectDomains: string[]; resourceDomains: string[]; frameDomains: string[] };
      prefersBorder: boolean;
      availableDisplayModes: ("inline" | "fullscreen")[];
    };
  };
}

export function resourceOf(built: string, origin: string): ViewResource {
  const html = built.replaceAll(ORIGIN_SLOT, origin);
  const hash = createHash("sha256").update(html).digest("hex").slice(0, 12);
  return {
    uri: VIEW_ADDRESSES.replace("{build}", hash),
    html,
    mimeType: VIEW_MIME_TYPE,
    _meta: {
      ui: {
        csp: { connectDomains: [], resourceDomains: [...VIEW_RESOURCE_DOMAINS], frameDomains: [] },
        prefersBorder: true,
        availableDisplayModes: ["inline", "fullscreen"],
      },
    },
  };
}

let cached: ViewResource | null = null;

/** The view, or null where it isn't built (a local server before `npm run build:views`): the tools then answer in words alone. */
export function viewResource(): ViewResource | null {
  if (cached) return cached;
  let built: string;
  try {
    built = readFileSync(path.join(process.cwd(), VIEW_FILE), "utf8");
  } catch {
    console.error(`[mcp-views] ${VIEW_FILE} is not built: run npm run build:views`);
    return null;
  }
  const view = resourceOf(built, hindsightOrigin());
  if (process.env.NODE_ENV === "production") cached = view;
  return view;
}
