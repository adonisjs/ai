# Review lens: Errors

## Scope

- **Rules** Whether changed code breaks a rule of the errors harness doc.

## Method

**Harness docs.** Open `AGENTS.md` or `CLAUDE.md` in the project root. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

Read `<harness>/server/errors.md`. Its rules are the rules of this lens.

Start at each changed `throw` and `catch`, and at each changed error in `src/errors.ts`, in any file of `src/`. Also start at each changed call to a service or a package that this package does not own, such as an HTTP API, a database or an SDK.
Follow each error out to the public method that throws it, to find if it is a failure that the consumer can handle or a mistake of the developer.

## Threshold

Report a finding when changed code breaks a rule as the rule is written.

Do not report:

- a choice that the harness doc lists under Valid Alternatives

## Reporting

- Name the `throw`, the `catch`, the call or the error, and the rule that it breaks, in the words of the doc. State the change that the rule asks for, such as the error to throw in its place.
- State what the defect costs the consumer, and when it happens.
- When several changed places break the same rule, report it once, and name each one.
