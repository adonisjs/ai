---
name: server-design-tests
description: "Use before you write or change a test, a mock, a fake, a fixture or a test factory in a Node.js library. Decides which tests to write, what each test asserts and what it fakes. Also use when you review a test, when a test uses `setTimeout` or a fixed delay, or when another skill needs a test for each behaviour."
---
# Design Tests

A **surface** is a place where a deliverable meets its consumer. A test proves a behaviour through a surface.

| Surface                                                | Its consumer                      | What the consumer can see                                                                                   |
| ------------------------------------------------------ | --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A function, a class or a value that the entry file exports | The developer who imports it      | The values that it returns, the errors that it throws, the events that it emits, and the files and records that it changes |
| A console command of the package                       | The person who runs it            | The exit code, the output, and the files that it changes                                                    |

Everything else is internal: a class or a function that the entry file does not export.

These rules apply to the tests of a library package for Node.js. They do not apply to frontend code.

**Harness docs.** Open `AGENTS.md`. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

Before you write a test, read `<harness>/server/testing.md`.

## Which tests to write

- Do not write dedicated tests for test factories, fixtures
  or fakes, even when the package exports them for use by
  other packages.
- Write a test of an internal class only for logic that has branches, a calculation or a state transition. The logic must also be hard to reach through the surface. Then ask: which bug would only this test catch? If the answer is "none", do not write it.
- Do not write a test for a getter, or for the behaviour of a dependency, such as `ioredis` or `node:fs`.
- Do not write a test for a config file, such as a CI workflow, `package.json`, or another project file.
- Do not write a test for a behaviour that a different test already proves.
- Write a test for each branch that produces a distinct observable behaviour.

## What a test does

- A test has three parts: the scenario, the action under test, and the assertions.
- Extract scenario setup only to hide details the test does
  not need. Keep the action under test and every assertion in
  the test body. Repetition alone does not justify an abstraction.
- Keep the code inline when an abstraction only renames an
  operation or forwards arguments.
- Let unexpected failures in setup, execution or cleanup fail the test.
  When the test expects a failure, assert it explicitly.
- Assert the value, event or state that the consumer observes.
  Do not convert it into another representation just to assert it.
- Write a separate test for each observable effect of an action.
- Do not assert that an internal method ran.
- Reach each state through the surface. If the surface cannot produce a state, do not test that state.
- Wait for a condition, not for time. Await the promise, or use the `done` callback that `<harness>/server/testing.md` gives. Do not use `setTimeout` or a fixed delay.

## Scenario setup

- Before building test infrastructure, research the capabilities
  of the testing framework and its ecosystem packages. Read their
  documentation.
  Use the APIs they provide wherever they meet the test's needs.
- The package that defines a concept owns its reusable test
  infrastructure. Export its factories through the `./factories`
  entry point so that downstream packages can reuse them.
- Before creating a test abstraction, look for an existing one
  in the package and its dependencies. Check whether it still
  meets the criteria for extracting scenario setup.
  If the abstraction fails that check, keep the setup inline.
- For an abstraction worth reusing, compare the two scenarios.
  If only the configuration differs, extend it to support both cases.
  See `<harness>/server/testing.md` for how to extend it.
- Keep the conditions that determine the expected outcome visible
  in the test. Use defaults only for details that do not affect
  the outcome.

## Fakes

- Fake an external service, the clock or a dependency that
  the consumer supplies through a public contract.
  See `<harness>/server/testing.md` for how to
  implement a fake.
- Do not fake a class of the package under test.
- Write each fake as a working implementation that keeps its data in memory. An object that only records calls is not a fake.

## Hand back

Give these blocks. Omit a block that has nothing in it.

- **Tests to add** — each behaviour that has no test, with its surface.
- **Tests to change** — each test that breaks a rule, with its file and the rule.
- **Tests to remove** — each test that these rules say not to write, with its file and the reason.
- **Warnings** — each behaviour that needs a helper or an assertion that `<harness>/server/testing.md` does not have.
