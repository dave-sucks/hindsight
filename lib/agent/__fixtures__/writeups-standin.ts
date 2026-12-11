/**
 * A stand-in for the RunEvent rows the write-ups are kept as
 * (lib/agent/writeups.ts): each a run mode (whose it is), its text and when it
 * was written. Its findMany answers both of the reader's queries as the
 * database would: the ids and modes in the book, newest first, by mode and by
 * time; then the rows by id. Its create keeps nothing.
 */
export interface StandinWriteup {
  mode: string;
  text: string;
  createdAt: Date;
  runId?: string;
}

type Query = { where: { id?: { in: string[] }; createdAt?: { lte?: Date; gte?: Date }; run?: { mode?: { in: string[] } } } };

export function writeupEvents(rows: () => StandinWriteup[]) {
  const all = () => rows().map((r, i) => ({ id: `writeup_${i}`, ...r })).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return {
    findMany: async ({ where }: Query) => {
      if (where.id) {
        const ids = where.id.in;
        return all()
          .filter((r) => ids.includes(r.id))
          .map((r) => ({ runId: r.runId ?? `run_${r.mode.toLowerCase()}`, title: `${r.mode} write-up`, message: r.text, createdAt: r.createdAt, run: { mode: r.mode } }));
      }
      const { lte, gte } = where.createdAt ?? {};
      const modes = where.run?.mode?.in;
      return all()
        .filter((r) => (!modes || modes.includes(r.mode)) && (!lte || r.createdAt <= lte) && (!gte || r.createdAt >= gte))
        .map((r) => ({ id: r.id, run: { mode: r.mode } }));
    },
    create: async () => ({}),
  };
}
