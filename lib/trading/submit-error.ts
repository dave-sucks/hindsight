/**
 * An order submit's error: "rejected" is a 4xx, the broker's definitive no, so it holds nothing and the order can
 * be marked REJECTED; "uncertain" (network, timeout, 5xx) may have landed, so the order stays PENDING for
 * reconcile-orders to find by client_order_id.
 */
export function classifyAlpacaError(err: unknown): "rejected" | "uncertain" {
  const e = err as { statusCode?: number; status?: number };
  const code = e?.statusCode ?? e?.status;
  return typeof code === "number" && code >= 400 && code < 500 ? "rejected" : "uncertain";
}
