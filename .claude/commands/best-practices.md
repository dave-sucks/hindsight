Read `docs/PRINCIPLES.md` in full. It is the standard for every agent change in this codebase, from the architecture down to the words in a sentence.

Before writing anything, settle two things:
- Which home the change belongs in (§3, §4), and, for a failure, what the agent was missing (§6): a fact, or the way an expert trader thinks about it (instructions, playbook, skill). A refusal is only for what is impossible or what an owner's setting forbids.
- Whether it survives both perspectives (§1): would an expert trader in this style do exactly this, and is it written the way §5 says?

If you're about to add a refusal, a condition or an "only when" in code to fix a failure, stop: ask what the agent was missing and fix that, measured across cases.
