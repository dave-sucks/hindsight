/**
 * Every agent, as the Agents page lists it (docs/plans/AGENT_ENGINE.md): each
 * one's record, which the engine builds its request from.
 */
import type { AgentRecord } from "../types";
import { PORTFOLIO_MANAGER } from "./portfolio-manager";
import { PORTFOLIO_DIGEST } from "./portfolio-digest";
import { MARKET_REVIEWER } from "./market-reviewer";
import { WRITER } from "./writer";
import { HOLDING_REFRESH } from "./holding-refresh";
import { TRIGGER_RUN } from "./trigger-run";
import { POST_TRADE_WRITEUP } from "./post-trade-writeup";
import { AFTER_BUY } from "./after-buy";
import { MORNING_RUN } from "./morning-run";
import { CHAT } from "./chat";
import { EARNINGS_WINNERS } from "./earnings-winners";
import { SECOND_LOOK } from "./second-look";
import { LEADERS } from "./leaders";
import { FDA_DATES } from "./fda-dates";
import { QUALITY_BENCH } from "./quality-bench";
import { FUNDAMENTAL_ACCELERATION } from "./fundamental-acceleration";
import { LOOK_BACK } from "./look-back";
import { DESK_REVIEW } from "./desk-review";

/** In the order they moved onto the engine. */
export const AGENTS: readonly AgentRecord[] = [PORTFOLIO_MANAGER, MARKET_REVIEWER, PORTFOLIO_DIGEST, WRITER, HOLDING_REFRESH, TRIGGER_RUN, POST_TRADE_WRITEUP, MORNING_RUN, CHAT, EARNINGS_WINNERS, AFTER_BUY, SECOND_LOOK, LEADERS, FDA_DATES, QUALITY_BENCH, LOOK_BACK, DESK_REVIEW, FUNDAMENTAL_ACCELERATION];
