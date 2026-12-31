---
name: server-package-design
description: "Use before you write or change a public method of a Node.js library that a consumer must be able to watch, change, cancel or fake. Decides if a new feature needs a debug log, events, a logger, hooks or tracing, if a long operation accepts an `AbortSignal`, and if the package ships a fake or a test factory for its consumers. Also use when you review such a method, or when a consumer asks for debug logs, events, logs or OpenTelemetry spans, for a way to change a result or to cancel a call, or for a fake to use in their tests."
---
# Package Design

A library package has four **pillars**:

- A debug log, through `obug`.
- Events or a logger.
- Hooks.
- Tracing, through a tracing channel.

For each feature, decide which pillars it needs, and where. A feature can need none.

These rules apply to the code under `src/` of a library package for Node.js. They do not apply to frontend code.

**Harness docs.** Open `CLAUDE.md`. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

## Debug log

- Read `<harness>/server/debugging.md` before you add or review a debug log.
- Add a debug log to each feature.
- Write a debug log at each choice that the code makes, such as a fallback or a value that it reads from a cache.
- Write a debug log when the code skips an input or refuses a change of state.
- Write a debug log of the config that the package loads.
- Say what the package does, not how the code does it. Write `sending email, subject "%s"`, not `emitting mail:sending`.
- A debug log can repeat what an event or a tracing span shows.
- Turn the log on and run the feature. If the output does not show what the package did, and why it skipped the other paths, add the missing debug logs.

## Events

- Emit an event only when a consumer has a reason to act on it, such as to record a login. Keep a fact that only the package uses out of events.
- Add an event before an operation, such as `mail:sending`, only when a consumer needs it. Such an event needs two events after the operation: one when it succeeds, and one when it fails.
- Emit an event for a failure only when the caller cannot catch the error. That is when the failure happens in the background, such as in a queue, or when an event before the operation already announced it.
- Give the event after an operation the data of the event before it, and the result. Give the failure event the data of the event before it, and the error.
- Put the name of the instance that ran the operation in each event, such as the name of the mailer.
- Emit an event without `await`. A listener cannot change the result of the operation. When the consumer's code must finish before the operation goes on, use a hook.
- Name each event `<scope>:<action>` in snake_case. An action that ends in `-ing` fires before the operation, such as `mail:sending`. An action in the past tense fires after it, such as `mail:sent`.
- Name the events of an operation that can fail, such as a login, `…_attempted` before it, and `…_succeeded` or `…_failed` after it.

## Logger

- Write a log for a failure that the package handles and does not throw, such as a lost connection that it opens again.
- Write a log for a security event, such as a failed login or a bad signature.
- Write a log when a process that keeps running starts and stops, such as a queue worker.
- Do not log an error that the package throws. The caller handles it.
- Do not put a password, a token, a key or personal data in a log.
- Take the logger from the consumer. When the consumer gives no logger, write no logs.

## Hooks

- Add a hook when the consumer's code must change the data of an operation or stop it, such as to hash a password before a save.
- Run each handler of a hook in the order that it was added, and wait for each one.
- Add a slot in place of a hook when one piece of code gives the whole answer, such as how to render an error. When the slot is set twice, the package uses the code that was set last.
- When the consumer extends the class, make the slot a `protected` method that the consumer overrides.
- When the consumer does not own the class, let the consumer set the slot through a macro: a method that the consumer adds to a class of the package when the app starts. Read `<harness>/server/extension.md`.

## Tracing

- Read `<harness>/server/tracing.md` before you design or review a public method or a handler that does I/O or can fail. It decides which operations get a tracing span.

## Cancellation

- Read `<harness>/server/cancellation.md` before you design or review a method that waits on a network, a timer, a child process, a stream or a file. It decides when the method accepts an `AbortSignal`.

## Fakes and factories

- Ship a fake when a consumer calls a method whose effect its own tests must not run for real, such as sending mail, pushing a job or hashing slowly.
- Give the main object of the package a `fake()` method. It swaps the real implementation for the fake and returns the fake.
- Make the fake record each call. Give it `assert*` methods that check the recorded calls, such as `assertSent()` and `assertNoneSent()`.
- When an `assert*` method fails, throw `AssertionError` from `node:assert`, with `message`, `expected` and `actual`.
- Give the main object a `restore()` method that puts the real implementation back. When a test calls `fake()` while a fake is active, restore the first fake before you make the second one.
- Give the fake a `[Symbol.dispose]()` method that calls `restore()`, so that a test can write `using fake = manager.fake()`.
- Ship test factories when a consumer imports a class of the package to build on it, and uses that class in its own tests.
- Export the factories through the `./factories` subpath.
- Make each factory build a ready instance with defaults, through `merge(config).create()`.

## Hand back

Start with the receipt: `Reads: <the harness docs read this run>`. Then give these blocks. Omit a block that has nothing in it.

- **Pillars to add**: each debug log, event, log, hook, slot or tracing span that is missing, with its file and its place.
- **Signals to add**: each method that must accept an `AbortSignal` and does not, with its file.
- **Fakes and factories to add**: each one that is missing, with the class or the method that needs it.
- **Rules broken**: each one with its file and the rule.
