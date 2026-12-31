# Testing

## Contents

Read when writing or changing a test of a library package.

- Write a test for a new feature or a bug fix
- Change or fix a test

## Recommended Defaults

- Write each test with Japa.
- Run the tests with the `test` script of the package.
- Filter by file with `--files`, as in `npm test -- --files tests/hooks.spec.ts`.
- Filter by test title with `--tests`.
- Filter by group with `--groups`.
- Filter by tag with `--tags`.
- Re-run only the last failed tests with `--failed`.
- Stop on the first failure with `--bail`.
- Make each test independent of the order of the tests.
- Run each test against the real dependency: a real Redis or database from the compose file of the package, real files in a temporary folder through `@japa/file-system`, a real HTTP server, and real timers.
- Cover one file or one class of `src/` in each spec file of `tests/`.
- Name a group after its subject, in the form `'<Subject> | <topic>'`. Give a group that covers the whole subject only its name.
- Write each test title as a lowercase phrase that starts with a verb and states one behaviour, such as `'verify hash using a driver'`.
- Undo each change that a test makes with `cleanup(() => …)`, on the line after the change. A change is any state that outlives the test, such as an open server, a connection, a file or an env variable.
- Make a test helper that makes a change register its own cleanup through `getActiveTest()`.
- Return the cleanup function from a `setup` hook. Do not write a separate `teardown`.
- Use `assert.throws` for a synchronous error and `await assert.rejects` for a rejected promise.
- Pass the full error message as a string to either assertion.
- Use `assert.plan(n)` with `try` and `catch` when the test also checks other fields of the error.
- Switch `@poppinss/cliui` to raw mode in a test of a package that prints through it, and assert the lines with `getLogs()`.
- Record call order in a local `const stack: string[] = []`. Push a name on each call, and assert the whole array with `assert.deepEqual(stack, [...])`.
- Give each driver its own spec file.
- Use the same test titles for the contract in each driver spec, so that the specs compare line by line.
- Test the types of the public API with `expectTypeOf` and `@ts-expect-error`.
- Put the type tests in their own files, apart from the runtime tests.

## Valid Alternatives

- Use `group.each.setup` for a reset that each test of the group needs.
- Use `group.setup` for a costly setup that each test of the group can share, such as a server that the group starts once.
- Use `test.macro(...)` when several tests share a setup with arguments and a cleanup.
- Use the `(ctx, done)` signature with `.waitForDone()` when the code under test fires an event or calls a callback, and there is no promise to await.
- Chain `.throws('message')` on the test when the whole purpose of the test is the throw.
- Use `.with(rows).run(fn)` to run one test for many inputs.
- Use `freezeTime(date)` or `timeTravel('<n> days')` from `@japa/runner` for code that reads the time. Both restore at the end of the test.
- Use `.skip(condition, 'reason')` for a test that cannot run in this environment.
- Use `.fails('reason')` for a test of a known bug.

## Avoid By Default

- Do not use a group hook to undo a change that one test makes, such as `group.each.teardown(() => server.close())`. Use `cleanup(() => server.close())` in the test.
- Do not use a regex to assert a message, such as `assert.throws(fn, /missing/)`. Use the full message as a string.
- Do not check call order with a spy or a call count. Use a `stack` array.
- Do not use `.retry(n)` for a flaky test of your own code. Use an `await` on the condition, such as `await once(server, 'listening')`.
- Use `.retry(n)` only when the flake is in an outside dependency.

## Invalid Patterns

- Do not use a mocking library, such as Sinon, `vi.mock` or `jest.mock`. Use the real dependency or a fake, as shown in "Implement a fake for a consumer-supplied dependency".
- Do not write one shared test suite that loops over all the drivers. Use one spec file for each driver.
- Do not put a type test in a runtime spec, such as `expectTypeOf` inside a test that also calls the code. Use a separate type test file.
- Do not write a `for` loop to run one test for many inputs. Use `.with(rows).run(fn)`, so that Japa reports each row.
- Do not subscribe to an event inside a plain `async` test. The test ends before the listener runs. Use `.waitForDone()`, or await a promise.
- Do not leave `.pin()` in a committed test. Use `--tests` to run one test.

## Recipes

The recipes leave out the license header of the file.

### Configure the test runner

Install the Japa packages with the package manager of the project.

```sh
npm install -D @japa/runner @japa/assert @japa/expect-type @japa/file-system @poppinss/ts-exec typescript
```

```json title="package.json"
{
  "scripts": {
    "test": "node --import=@poppinss/ts-exec bin/test.ts"
  }
}
```

```ts title="bin/test.ts"
import { assert } from '@japa/assert'
import { fileSystem } from '@japa/file-system'
import { expectTypeOf } from '@japa/expect-type'
import { configure, processCLIArgs, run } from '@japa/runner'

processCLIArgs(process.argv.splice(2))

configure({
  files: ['tests/**/*.spec.ts'],
  plugins: [assert(), expectTypeOf(), fileSystem()],
})

run()
```

### Undo a change on the next line

```ts title="tests/webhook_sender.spec.ts"
import { test } from '@japa/runner'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { WebhookSender } from '../src/webhook_sender.ts'

test.group('Webhook sender', () => {
  test('post the payload to the URL of the webhook', async ({ assert, cleanup }) => {
    const server = createServer((_, res) => res.writeHead(204).end())
    server.listen(3333)
    cleanup(() => server.close())
    await once(server, 'listening')

    const response = await new WebhookSender().deliver('http://localhost:3333', { event: 'order.paid' })

    assert.equal(response.status, 204)
  })
})
```

### Clean up from a test helper

```ts title="tests/helpers.ts"
import { getActiveTest } from '@japa/runner'

export function useEnv(name: string, value: string) {
  const previous = process.env[name]
  process.env[name] = value
  getActiveTest()?.cleanup(() => {
    if (previous === undefined) {
      delete process.env[name]
      return
    }

    process.env[name] = previous
  })
}
```

### Implement a fake for a consumer-supplied dependency

```ts title="src/types.ts"
export interface Store {
  get(key: string): Promise<string | undefined>
  set(key: string, value: string): Promise<void>
  delete(key: string): Promise<void>
}
```

```ts title="tests/fakes/in_memory_store.ts"
import type { Store } from '../../src/types.ts'

export class InMemoryStore implements Store {
  #values = new Map<string, string>()

  async get(key: string) {
    return this.#values.get(key)
  }

  async set(key: string, value: string) {
    this.#values.set(key, value)
  }

  async delete(key: string) {
    this.#values.delete(key)
  }
}
```

### Extend a factory to support another configuration

The store starts empty. Add `withEntries` to support tests that
need a store with existing data.

```ts title="tests/factories/store_factory.ts"
import { InMemoryStore } from '../fakes/in_memory_store.ts'

export class StoreFactory {
  #entries: Record<string, string> = {}

  withEntries(entries: Record<string, string>) {
    this.#entries = entries
    return this
  }

  async create() {
    const store = new InMemoryStore()

    for (const [key, value] of Object.entries(this.#entries)) {
      await store.set(key, value)
    }

    return store
  }
}
```

### Set up the scenario and exercise the behaviour

This example assumes the package exports a `Preferences` class
that accepts a `Store`. Its `getTheme` method returns the stored
theme or the supplied default when no theme exists.

```ts title="tests/preferences.spec.ts"
import { test } from '@japa/runner'
import { StoreFactory } from './factories/store_factory.ts'
import { Preferences } from '../src/main.ts'

test('return the default theme when the store is empty', async ({ assert }) => {
  // Scenario
  const store = await new StoreFactory().create()
  const preferences = new Preferences(store)

  // Action
  const theme = await preferences.getTheme('light')

  // Assertion
  assert.equal(theme, 'light')
})

test('return the stored theme instead of the default theme', async ({ assert }) => {
  // Scenario
  const store = await new StoreFactory()
    .withEntries({ theme: 'dark' })
    .create()
  const preferences = new Preferences(store)

  // Action
  const theme = await preferences.getTheme('light')

  // Assertion
  assert.equal(theme, 'dark')
})
```

### Test code that reads files

The plugin removes the folder of `fs` after each test.

```ts title="tests/config_loader.spec.ts"
import { join } from 'node:path'
import { test } from '@japa/runner'
import { ConfigLoader } from '../src/config_loader.ts'

test.group('Config loader', () => {
  test('read the config from a JSON file', async ({ assert, fs }) => {
    await fs.createJson('config.json', { default: 'argon' })

    const config = await new ConfigLoader().load(join(fs.basePath, 'config.json'))

    assert.deepEqual(config, { default: 'argon' })
  })
})
```

### Assert the full message of an error

```ts title="tests/define_config.spec.ts"
import { test } from '@japa/runner'
import { defineConfig } from '../src/define_config.ts'

test.group('Define config', () => {
  test('raise error when a service has no route base path', ({ assert }) => {
    assert.throws(
      () => defineConfig({ default: 's3', services: { s3: {} } }),
      'Invalid drive config. Missing "routeBasePath" option in "services.s3" object'
    )
  })
})
```

### Assert the output of a command

This example assumes that the package already uses `@poppinss/cliui`.

```ts title="tests/lock_cleaner.spec.ts"
import { test } from '@japa/runner'
import { cliui } from '@poppinss/cliui'
import { LockCleaner } from '../src/lock_cleaner.ts'

test.group('Lock cleaner', () => {
  test('print the number of cleared locks', async ({ assert }) => {
    const ui = cliui({ mode: 'raw' })

    await new LockCleaner(ui).clear(['orders:1', 'orders:2'])

    assert.deepEqual(ui.logger.getLogs(), [
      { message: 'Cleared 2 locks', stream: 'stdout' },
      { message: '[ green(success) ] Done', stream: 'stdout' },
    ])
  })
})
```

### Record call order

```ts title="tests/hooks.spec.ts"
import { test } from '@japa/runner'
import { Hooks } from '../src/hooks.ts'

test.group('Hooks', () => {
  test('run the hooks in the order they were added', async ({ assert }) => {
    const stack: string[] = []
    const hooks = new Hooks()

    hooks.add('save', () => {
      stack.push('first')
    })
    hooks.add('save', () => {
      stack.push('second')
    })
    await hooks.runner('save').run()

    assert.deepEqual(stack, ['first', 'second'])
  })
})
```

### Give each driver its own spec

```sh
npm install ioredis
```

```yaml title="compose.yml"
services:
  redis:
    image: redis:7
    ports:
      - '6379:6379'
```

```sh
docker compose up -d
```

```ts title="tests/stores/redis.spec.ts"
import { test } from '@japa/runner'
import { Redis } from 'ioredis'
import { RedisStore } from '../../src/stores/redis.ts'

test.group('Redis store', () => {
  test('block key when all points have been consumed', async ({ assert, cleanup }) => {
    const connection = new Redis()
    cleanup(() => connection.quit())

    const store = new RedisStore(connection, { requests: 1, duration: '1 minute' })
    await store.consume('ip_localhost')
    cleanup(() => connection.del('ip_localhost'))

    await assert.rejects(() => store.consume('ip_localhost'), 'Too many requests')
  })
})
```

### Test the types in their own file

The `test` script does not check types. Include the type tests in the TypeScript project.
Keep the paths and types the project already uses.

```sh
npm install -D @types/node
```

```json title="tsconfig.json"
{
  "compilerOptions": {
    "allowImportingTsExtensions": true,
    "types": ["node", "@japa/expect-type"]
  },
  "include": ["src/**/*.ts", "tests/**/*.types.spec.ts"]
}
```

```json title="package.json"
{
  "scripts": {
    "typecheck": "tsc --noEmit"
  }
}
```

```ts title="src/types.ts"
export type HashConfig = {
  default: string
  list: Record<string, { driver: string }>
}
```

```ts title="tests/hash_manager.types.spec.ts"
import { test } from '@japa/runner'
import { HashManager } from '../src/hash_manager.ts'
import type { HashConfig } from '../src/types.ts'

test.group('Hash manager | types', () => {
  test('accept the config of the hashers', ({ expectTypeOf }) => {
    expectTypeOf(HashManager).constructorParameters.toEqualTypeOf<[HashConfig]>()
  })
})
```

Run the type check from the package directory.

```sh
npm run typecheck
```
