/**
 * Each agent's icon, the one its doc carries in the docs registry
 * (components/docs/registry.tsx), so an agent looks the same on the Agents
 * page and in the docs. A discovery agent is a search; an agent with no doc
 * of its own takes the icon of the agent it is a form of (the holding
 * refresh writes, the Auto write-up follows a trigger).
 */
import { Bot, CheckCircle2, Eye, FileText, MessageCircle, Newspaper, PenLine, Search, Sun, Zap, type LucideIcon } from "lucide-react";
import type { AgentId } from "@/lib/agent/engine/types";

const ICONS: Partial<Record<AgentId, LucideIcon>> = {
  portfolio_manager: FileText,
  market_reviewer: Newspaper,
  portfolio_digest: FileText,
  writer: PenLine,
  holding_refresh: PenLine,
  trigger_run: Zap,
  post_trade_writeup: Zap,
  morning_run: Sun,
  chat: MessageCircle,
  after_buy: CheckCircle2,
  look_back: Eye,
};

export function agentIcon(id: AgentId): LucideIcon {
  return ICONS[id] ?? (id.startsWith("discovery") ? Search : Bot);
}
