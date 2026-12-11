/**
 * The replay harness (DAV-311) — run a tool's real entry point against
 * production-shaped rows. See replay.ts for why it exists.
 */
export { replayRead, replayTool, replayWorkList, type Replay, type WorkListReplay, type ReplayOptions, type ReplayResult } from "@/lib/replay/replay";
export { oldLevelFieldsAsTriggerOps } from "@/lib/replay/old-level-fields";
export { healCase, healedTriggers, inTodaysWords } from "@/lib/replay/healed";
export { claimNow, ratedNow, writtenNow } from "@/lib/replay/rated";
export { asTheNewTools, replayCalls, sendAsTheRunWould, type ToolCall } from "@/lib/replay/new-tools";
export { prismaDouble, type PrismaDouble, type Row, type StoreSeed } from "@/lib/replay/prisma-double";
export {
  thesisRow,
  positionRow,
  thesisUpdateRow,
  openingOrderRow,
  agentConfigRow,
  accountRow,
  daysAgo,
  planTriggers,
  heldFloor,
  triggerSentences,
  REPLAY_ACCOUNT_ID,
  REPLAY_ANALYST_ID,
  REPLAY_RUN_ID,
  REPLAY_USER_ID,
} from "@/lib/replay/rows";
