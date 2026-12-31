# Review lens: Driver design

## Scope

- **Rules** Whether changed code breaks a rule of the `server-driver-design` skill (read `.claude/skills/server-driver-design/SKILL.md` or `.agents/skills/server-driver-design/SKILL.md` in full), or of a harness doc that it points to.

## Method

**Harness docs.** Open `AGENTS.md` or `CLAUDE.md` in the project root. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

Use the `server-driver-design` skill (read `.claude/skills/server-driver-design/SKILL.md` or `.agents/skills/server-driver-design/SKILL.md` in full), and read each harness doc that it points to. Their rules are the rules of this lens. Do not write the hand back of the skill.

Start at each driver contract, manager, wrapper, base class and driver that the change adds or changes, in any file of `src/`. Read them together with the other drivers of the same contract and with the config that lists the drivers. Also start at each changed call to an outside system, such as a database, a vendor API, a queue or a mail service, to find if it needs drivers.

## Threshold

Report a finding when changed code breaks a rule as the rule is written.

Do not report:

- a choice that a harness doc lists under Valid Alternatives

## Reporting

- Name the contract, the manager, the wrapper, the driver or the call, and the rule that it breaks, in the words of the skill or the doc. State the change that the rule asks for, such as the driver contract to add or the method that moves to the wrapper.
- State what the defect costs the consumer, and when it happens.
- When several changed drivers break the same rule, report it once, and name each one.
