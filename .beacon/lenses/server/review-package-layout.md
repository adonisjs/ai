# Review lens: Package layout

## Scope

- **Rules** Whether a changed file, folder or export breaks a rule of the package-layout harness doc.

## Method

**Harness docs.** Open `AGENTS.md` or `CLAUDE.md` in the project root. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

Read `<harness>/server/package-layout.md`. Its rules are the rules of this lens.

Start at each file and folder that the change adds, moves or renames, and at each changed export, in any file. Also start at each changed line of `exports` in `package.json`.
Read the root `index.ts` and `exports` in `package.json` together with them. Follow an exported type out to the public API that uses it, to find if its package is wrapped.

## Threshold

Report a finding when a changed file, folder or export breaks a rule as the rule is written.

Do not report:

- a choice that the harness doc lists under Valid Alternatives

## Reporting

- Name the file, the folder or the export, and the rule that it breaks, in the words of the doc. State the change that the rule asks for, such as the file that the export moves to.
- State what the defect costs, and when it happens.
- When several changed files or exports break the same rule, report it once, and name each one.
