---
name: server-api-design
description: "Use before you write or change the config check or the config shorthands, a lookup method, the cleanup of a resource, a command whose logic other code also runs, a builder, or a breaking change of a Node.js library. Decides how a package checks and shapes the input of the consumer, names the variants of a method, answers a lookup that finds nothing, cleans up what it opens, keeps the hot path cheap, builds a command on a class, and changes its API between majors. Also use when you review such code, or when a consumer reports a connection that stays open or a change that broke their code."
---
# API Design

The **public API** of a package is each class, method, function, config option and command that the package exports for a consumer.

These rules apply to the code under `src/` of a library package for Node.js. They do not apply to frontend code.

**Harness docs.** Open `CLAUDE.md`. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

## Config checks

- Check at run time the config that the consumer gives when it sets up the package, such as the object passed to `defineConfig`.
- Read `<harness>/server/errors.md` before you write or review the error of a config check.

## Config forms

- When the consumer can give a config in several forms, such as a shorthand like `'2h'` or a partly filled object, turn it into one full config, one time, where the package receives it.
- Make the rest of the package read only the full config.

## Builders

- When the consumer configures an object through chained method calls, such as a route, turn it into a plain object with `toJSON()` before the package uses it.
- Make the rest of the package read only the plain object, not the builder.

## Variants and lookups

- Return `null` from a lookup that finds nothing, not `undefined`.
- Give a lookup a twin that throws when it finds nothing, and name the twin with the suffix `OrFail`, such as `find()` and `findOrFail()`.

## Resources

- Give each resource that a class opens a cleanup method, such as for a connection, a child process, a listener or a temporary file.
- Make the cleanup safe to call more than once.
- Do not throw from a cleanup. Report its error, such as through an event.
- When an operation fails halfway, remove what it already made. Then throw the original error again.
- Give a manager that holds many resources a `closeAll()` method.

## Hot path

The **hot path** is the code in which a program spends most of its time when it runs, such as the code that a server runs for each request. A profiler, such as a flame graph, shows it.

- On the hot path, build a costly value when a caller first asks for it, and keep it in a `#` field.
- On the hot path, skip the data of an event when the event has no listener.
- Add a benchmark to the repository for each choice that you make for speed.

## Commands

- When a command runs logic that other code must also run, such as a build or a migration, put the logic in an exported class with a public API.
- Make the command only read the flags, call the class and print the result.
- Keep the logic in the command when no other code needs it.
- Print only from the command. Make a class of the package report a failure through an error, a callback such as `onError`, or its result.
- When a command fails, print the error. Then set `process.exitCode = 1`. Do not call `process.exit()`.

## Breaking changes

- When a change would break the code of a consumer, and the package had its first public release, add the new API. Mark the old API as deprecated.
- Keep the deprecated API working until the next major. Remove it in the next major.
- Before the first public release, and in an alpha or a preview, make a breaking change directly, with no deprecation.

## Configuring children through a parent

- When a parent object creates child objects, give the parent a method for each change that consumers often make to all the children, such as `prefix()` on a route group.
- Give the parent a `tap(callback)` method for each other change. It passes each child to the callback.
- When the children are of different kinds, let `tap` take a filter, such as `tap(filter, callback)`.

## Hand back

Start with the receipt: `Reads: <the harness docs read this run>`. Then give these blocks. Omit a block that has nothing in it.

- **Rules broken**: each one with its file and the rule.
- **Deprecations to add**: each breaking change that has no deprecation, with its file.
