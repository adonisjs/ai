# Review lens: Package design

## Scope

- **Rules** Whether changed code breaks a rule of the `server-package-design` skill (read `.claude/skills/server-package-design/SKILL.md` or `.agents/skills/server-package-design/SKILL.md` in full), or of a harness doc that it points to.

## Method

**Harness docs.** Open `AGENTS.md` or `CLAUDE.md` in the project root. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

Use the `server-package-design` skill (read `.claude/skills/server-package-design/SKILL.md` or `.agents/skills/server-package-design/SKILL.md` in full), and read each harness doc that it points to. Their rules are the rules of this lens. Do not write the hand back of the skill.

Start at each changed line in any file of `src/`. Follow it out to the public method or the handler that runs it. Follow that method in to the code that it runs, to find each choice, each I/O call and each wait. Also start at each debug log, event, log, hook, slot, tracing span, fake and factory that the change adds or changes.

## Threshold

Report a finding when changed code breaks a rule as the rule is written.

Do not report:

- a choice that a harness doc lists under Valid Alternatives

## Reporting

- Name the method or the code, and the rule that it breaks, in the words of the skill or the doc. State the change that the rule asks for, such as the debug log, the event or the fake to add, and its place.
- State what the defect costs the consumer, and when it happens.
- When several changed methods break the same rule, report it once, and name each one.
