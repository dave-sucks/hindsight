import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  // The guide's markdown is read from disk by the /docs pages (lib/docs/guide.ts), and every
  // agent's instructions from lib/agent/engine/agents/*.md (lib/agent/engine/instructions.ts), and each
  // situation's skill from lib/agent/engine/skills/*.md (lib/agent/situation-skills.ts). What an outside app
  // is told is lib/mcp/instructions.md (lib/mcp/server.ts), its skills are lib/mcp/skills/ and the agents' files they
  // import (lib/mcp/skills.ts; "/**/*" matches no path one level deep, so /mcp names those files itself), and the view it
  // draws our answers in is built first in `npm run build` (mcp-views/resource.ts).
  outputFileTracingIncludes: {
    "/**/*": ["./lib/agent/engine/agents/*.md", "./lib/agent/engine/skills/*.md"],
    "/mcp": ["./lib/mcp/**/*.md", "./lib/agent/engine/agents/*.md", "./mcp-views/dist/index.html"],
    "/mcp/skills/[name]": ["./lib/mcp/skills/**/*.md"],
    "/": ["./lib/agent/engine/agents/*.md", "./lib/agent/engine/skills/*.md"],
    "/docs": ["./docs/guide/**/*.md"],
    "/docs/[slug]": ["./docs/guide/**/*.md"],
    "/how-it-works": ["./docs/guide/**/*.md"],
  },
  images: {
    remotePatterns: [
      { hostname: "www.google.com" },          // Google Favicons S2
      { hostname: "static2.finnhub.io" },      // Finnhub logo
      { hostname: "www.redditstatic.com" },     // Reddit icon
    ],
  },
};

export default nextConfig;
