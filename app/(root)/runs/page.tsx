import { redirect } from "next/navigation";

/** The runs moved to the Agents page's Runs tab (2026-12-09); an old link lands there with its filters. A run's own page is still /runs/[id]. */
export default async function RunsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (v) qs.set(k, v);
  const q = qs.toString();
  redirect(q ? `/agents?${q}` : "/agents");
}
