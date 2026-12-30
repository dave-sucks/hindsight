/**
 * The skills an outside app can load: each folder in ./skills is one, its SKILL.md a short opening and our agents' own
 * instruction files, imported by the line their files use, so an app reads the words our agents read.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { memorySkillFiles, SkillsExtension, type SkillCatalog } from "@modelcontextprotocol/server/ext/skills";
import { withImports } from "@/lib/agent/engine/instructions";

const DIR = path.join(process.cwd(), "lib", "mcp", "skills");

/** Each skill's name, which is its folder's. */
export const skillNames = (): string[] => readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);

/** One skill's SKILL.md as an app gets it. */
export const skillText = (name: string): string => withImports(readFileSync(path.join(DIR, name, "SKILL.md"), "utf8"));

let catalog: Promise<SkillCatalog> | null = null;
/** The skills as the protocol's skills extension serves them: listed, read, and each with its size and digest. */
export const mcpSkills = (): Promise<SkillCatalog> =>
  (catalog ??= SkillsExtension.load(memorySkillFiles(Object.fromEntries(skillNames().map((name) => [`${name}/SKILL.md`, skillText(name)])))));
