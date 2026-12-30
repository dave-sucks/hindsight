/**
 * One of Hindsight's skills as a file, for an app that is given one by hand (ChatGPT). It asks for no sign-in: the text is
 * in our public repository, and holds nothing of an account.
 */
import { skillNames, skillText } from "@/lib/mcp/skills";

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!skillNames().includes(name)) return new Response("No skill by that name.", { status: 404 });
  return new Response(skillText(name), { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": 'attachment; filename="SKILL.md"' } });
}
