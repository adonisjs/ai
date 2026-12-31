# Review lens: Security

## Scope

- **Rules** Whether changed code breaks a rule of the cryptography harness doc.

## Method

**Harness docs.** Open `AGENTS.md` or `CLAUDE.md` in the project root. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

Read `<harness>/server/cryptography.md`. Its rules are the rules of this lens.

A **sensitive value** is a value in one of two cases:

- It holds a password, a key, a secret, a token, a signature or a session id, or it grants access to a service.
- The package hands it to a client, and the client must not read it or must not change it, such as a value in a cookie, a URL or session data that the package reads back later.

Decide from what the value holds and how the code uses it, such as a header that it sends to an API or a value that it passes to a hashing library. Do not decide from its type. A plain `string` can hold a key.

Start at each changed config option, argument, field and return value, in any file of `src/`. Find if it holds a sensitive value. Also start at each changed line that writes a value to a cookie, a URL or session data. Follow each sensitive value from where it comes in to each place that logs, stores, compares, encrypts, signs, releases or hands it to a client.

## Threshold

Report a finding when changed code breaks a rule as the rule is written.

Do not report:

- a choice that the harness doc lists under Valid Alternatives

## Reporting

- Name the code and the rule that it breaks, in the words of the doc. State the change that the rule asks for, such as the `safeEqual` call or the purpose to pass.
- State what the defect costs the consumer, and when it happens.
- When several changed places break the same rule, report it once, and name each one.
