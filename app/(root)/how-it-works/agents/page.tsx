import { redirect } from "next/navigation";

/** The agents moved out of the tour onto the Agents page (2026-12-09); an old link lands on its Agents tab. */
export default function DocsAgentsPage() {
  redirect("/agents?tab=agents");
}
