# Review lens: API design

## Scope

- **Rules** Whether changed code breaks a rule of the `server-api-design` skill (read `.claude/skills/server-api-design/SKILL.md` or `.agents/skills/server-api-design/SKILL.md` in full), or of a harness doc that it points to.

## Method

**Harness docs.** Open `AGENTS.md` or `CLAUDE.md` in the project root. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

Use the `server-api-design` skill (read `.claude/skills/server-api-design/SKILL.md` or `.agents/skills/server-api-design/SKILL.md` in full), and read each harness doc that it points to. Their rules are the rules of this lens. Do not write the hand back of the skill.

Start at each changed line in any file of `src/`. Follow it out to the public class, method, config or command that runs it. Read the root `index.ts` and `exports` in `package.json`, to find if the consumer can reach it. Follow that class, method, config or command in to the code that it runs, to find each resource that it opens. Find the code that is on the hot path, as the skill defines it. Also start at each public export, method or option that the change removes or renames.

## Threshold

Report a finding when changed code breaks a rule as the rule is written.

Do not report:

- a choice that a harness doc lists under Valid Alternatives

## Reporting

- Name the class, the method, the config or the command, and the rule that it breaks, in the words of the skill or the doc. State the change that the rule asks for, such as the `OrFail` twin to add or the deprecation to keep.
- State what the defect costs the consumer, and when it happens.
- When several changed methods break the same rule, report it once, and name each one.
