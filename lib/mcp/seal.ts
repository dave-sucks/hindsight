/**
 * Something handed to an app to send back later, sealed so it comes back only as it left: signed with a key of its own
 * for each use, for one connection on one account and book, and for a time. Signed, not hidden: nothing secret goes in.
 */
import { createRequestStateCodec, type ServerContext } from "@modelcontextprotocol/server";
import { derivedKey } from "@/lib/crypto";
import type { McpCaller } from "./context";

// The library hands the request to `bind`, and ours reads the caller instead.
const unread = {} as ServerContext;

/** Null when this server has no key to seal with. `open` gives null for anything altered, expired or another connection's. */
export function sealer<T>(use: string, caller: Pick<McpCaller, "connectionId" | "accountId" | "environment">, ttlSeconds?: number): { seal: (value: T) => Promise<string>; open: (sent: string) => Promise<T | null> } | null {
  let key: Buffer;
  try {
    key = derivedKey(use);
  } catch {
    return null;
  }
  const codec = createRequestStateCodec<T>({ key, ttlSeconds, bind: () => [caller.connectionId, caller.accountId, caller.environment].join("|") });
  return { seal: (value) => codec.mint(value, unread), open: (sent) => codec.verify(sent, unread).catch(() => null) };
}
