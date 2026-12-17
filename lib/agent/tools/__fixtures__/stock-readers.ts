/**
 * The read's writers in their homes (our-stocks.ts, theses-text.ts, row-for-model.ts), loaded in a registry of their
 * own, so a replay's modules stay its own.
 */
export async function stockReaders() {
  let our!: typeof import("@/lib/agent/tools/our-stocks");
  let texts!: typeof import("@/lib/agent/theses-text");
  let rows!: typeof import("@/lib/agent/row-for-model");
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    our = await import("@/lib/agent/tools/our-stocks");
    texts = await import("@/lib/agent/theses-text");
    rows = await import("@/lib/agent/row-for-model");
  });
  return { ROW_FACTS: rows.ROW_FACTS, rowsForModel: our.rowsForModel, thesesForModel: our.thesesForModel, thesesText: texts.thesesText };
}
