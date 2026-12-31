# Review lens: Tests

## Scope

- **Coverage** Whether a changed behaviour has no test that proves it through its surface. The test can be missing, or the change can delete or skip it. Its assertions can also pass when the behaviour breaks.
- **Rules** Whether a changed test, fixture, factory or fake breaks a rule of the `server-design-tests` skill (read `.claude/skills/server-design-tests/SKILL.md` or `.agents/skills/server-design-tests/SKILL.md` in full), or of a harness doc that it points to.

## Method

**Harness docs.** Open `AGENTS.md` or `CLAUDE.md` in the project root. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

Use the `server-design-tests` skill (read `.claude/skills/server-design-tests/SKILL.md` or `.agents/skills/server-design-tests/SKILL.md` in full), and read each harness doc that it points to. Their rules are the rules of this lens. Do not write the hand back of the skill.

Start at each changed line of code under `src/`, in any file. Follow it out to the surface that runs it: a function, a class or a value that the entry file of the package exports, or a console command of the package. Find the tests of that surface. Check whether they prove the changed behaviour.
Follow each changed fixture, factory and fake to the tests
that use it.
Follow each changed test to the helpers, fixtures, factories
and fakes it uses, including those outside the diff.
Check whether each abstraction meets the scenario setup
criteria of the skill.

## Threshold

Report a finding in either case:

- A changed behaviour has no test that proves it through its surface.
- A changed test, fixture, factory or fake breaks a rule as written.

Do not report:

- a behaviour that the skill says not to test, such as a getter, a config file, the behaviour of a dependency, or a state that the surface cannot produce
- a change that keeps the behaviour and introduces no rule violation, such as a rename or a move
- a choice that a harness doc lists under Valid Alternatives

## Reporting

- For a missing test, name the behaviour, its surface, and what can break with no test to catch it, and when. State the test to add: the suite and the helpers that `<harness>/server/testing.md` names for that surface.
- For a broken rule, name the test, fixture, factory or fake and the rule that it breaks, in the words of the skill or doc. State what the broken rule lets through, and when. State the change that the rule asks for.
- When several changed behaviours, tests, fixtures, factories or fakes have the same defect, report it once, and name each one.
