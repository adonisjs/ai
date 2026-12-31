# Code style

## Contents

Read when writing or changing any code in a library package.

- Use early returns, and flat groups for compound conditions
- Use `ts-pattern` for a decision on the shape of a value
- Keep a public method as a table of contents
- Use full names
- Give a compound condition a named boolean
- Use `map`, `filter`, `forEach` or `for … of`, not `reduce`
- Write two methods for two modes, not a boolean argument
- Use `#private` members, and `protected` only for an override
- Give each member a docblock, and write each comment as `/** */`
- Use an `as const` object or a string union, not `enum`

## Recommended Defaults

- Handle each case that ends a method early first. Give each case its own `if` block that ends with `return` or `throw`.
- Put a `/** */` comment over each case block that names the case.
- Put the main path last, with no `else`.
- Split compound conditions into groups. Make each group a flat `if` block that returns.
- Add `ts-pattern` to the `dependencies` of the package before you use `match()`.
- Use `match()` from `ts-pattern` when the result depends on the shape of a value, such as a combination of fields or a tuple like `[state, event]`, and each case returns a value.
- End each match with `.exhaustive()`.
- Use a plain `if` for a guard, for a check of one condition, for steps that do work, and on the hot path.
- Keep a public method short. When it has three or more steps that each deserve a name, call each step as a `#private` method. A step deserves a name when it is a block of several lines with its own job.
- Name each step with a verb and an object.
- Keep a method with fewer than three steps inline. A call to a `#private` method that other methods share is fine, and its code stays in that method.
- Read each new or changed name on its own. Ignore the implementation, comments and surrounding explanation.
- Say what you expect the name to mean. Then check what the code represents or does.
- Choose another name if you cannot tell what to expect or if your expectation differs from what the code represents or does.
- For example, `hasNoBody` suggests that the request has no body. A check for a view or zone tells you which kind of address the request uses. It cannot tell you whether the request has a body.
- Use full words for names. Use a short form only when it is an established abbreviation, such as `ctx`, `fn`, `qs` or `trx`.
- Start the name of a boolean with `is`, `has`, `should`, `using` or `can`.
- Put the unit in the name of a value that has a unit, such as `ttlSeconds`.
- Put a compound condition in a named `const` before the `if` that tests it, such as `const hasEmptyBody = …`.
- Use `map` and `filter` to build a new list from a list.
- Use `forEach` to do work for each item.
- Use `for … of` when the work for each item uses `await`.
- Write two methods with names that say each mode when a method needs two modes, such as `save()` and `saveQuietly()`.
- Make each field and method that only the class uses an ECMAScript `#private` member.
- Mark a member `protected` only when a subclass is meant to override it or read it.
- Give each class, function, field and method a `/** */` docblock, `#private` members too. This rule does not apply to the code in `tests/`.
- Give each public member a `@param name - text` line for each parameter. This rule does not apply to test infrastructure such as factories and fakes.
- Give each public member an example in a `ts` fence. This rule does not apply to test infrastructure such as factories and fakes.
- Write a comment inside a method body as a `/** */` block. It names the step, and gives the reason when the reason is not clear from the code.
- Start each file with the license header of the package, as the recipe "Start a file with the license header" shows.
- Define a set of named values as a plain object with `as const`.
- Type a fixed set of values as a union of string literals.
- End each static relative import with `.ts`.
- Set `"rewriteRelativeImportExtensions": true` in `compilerOptions` of `tsconfig.json`, so the build turns each `.ts` import into `.js`. A shared preset can set it, such as `@adonisjs/tsconfig/tsconfig.package.json`.
- Import a Node.js built-in as `node:<name>`.
- Name each file in snake_case.
- Export one class from a file.
- Name the file after the class: `HashManager` lives in `hash_manager.ts`.

## Valid Alternatives

- Export a second class from a file when it extends the first class and has no use alone, such as `ReadOnlyValuesStore` and `ValuesStore`.

## Avoid By Default

- Do not use `reduce`. Use `forEach` that writes into a named variable, as the recipe "Build a result without `reduce`" shows.
- Do not use `.run()` to end a `ts-pattern` match. It skips the compile-time check. Use `.exhaustive()`.
- Do not use `match()` on the hot path. It builds a new chain on each call. Use a plain `if`.
- Do not split a method with one or two steps into `#private` methods. Keep the work inline in the method.
- Do not write a `//` comment. Use a `/** */` block.

## Invalid Patterns

- Do not use the TypeScript `private` keyword. Use a `#private` member.
- Do not use a TypeScript `enum`. Use an `as const` object or a union of string literals.
- Do not write `else` after a block that ends with `return` or `throw`. Use an early return, and put the code after the block.
- Do not nest an `if` inside an `if` to test compound conditions. Use flat groups that each return, as the recipe "Return early for each case" shows.
- Do not give a method a boolean argument that switches between two modes, such as `has(key, checkLength = true)`. Write two named methods.
- Do not end a relative import with `.js`, or leave out the extension. Use `.ts`.
- Do not import a built-in without the prefix, such as `'fs'`. Use `'node:fs'`.
- Do not shorten a word that has no established abbreviation, such as `usr` for `user` or `cnt` for `count`. Use the full word.

## Recipes

The other recipes leave out the license header of the file.

### Start a file with the license header

```ts title="src/hash_manager.ts"
/*
 * @acme/hash
 *
 * (c) Acme
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */
```

### Return early for each case

```ts title="src/resolver.ts"
/**
 * Resolves bindings from the container.
 */
export class Resolver {
  /**
   * The values that tests swapped in, by binding
   */
  #swaps: Map<string, unknown> = new Map()

  /**
   * The factories that apply to one parent only, by binding
   */
  #contextual: Map<string, () => unknown> = new Map()

  /**
   * The factories of the plain bindings, by binding
   */
  #bindings: Map<string, () => unknown> = new Map()

  /**
   * Returns the value of a binding. A swap wins over a contextual
   * binding, and a contextual binding wins over a plain binding.
   */
  #resolveFor(binding: string) {
    /**
     * A swap from a test replaces each other binding
     */
    if (this.#swaps.has(binding)) {
      return this.#swaps.get(binding)
    }

    /**
     * A contextual binding applies to one parent only
     */
    const contextual = this.#contextual.get(binding)
    if (contextual) {
      return contextual()
    }

    return this.#bindings.get(binding)?.() ?? null
  }
}
```

### Match on the shape of a value

```sh
npm install ts-pattern
```

```ts title="src/types.ts"
/**
 * The result of one delivery of a message
 */
export type DeliveryResult =
  | { status: 'sent' }
  | { status: 'failed'; isRetryable: boolean }
```

```ts title="src/delivery.ts"
import { match } from 'ts-pattern'
import type { DeliveryResult } from './types.ts'

/**
 * Returns what the queue does next with a message after one delivery.
 *
 * @param result - The result of the delivery
 *
 * @example
 * ```ts
 * const step = nextStep({ status: 'failed', isRetryable: true })
 * ```
 */
export function nextStep(result: DeliveryResult) {
  return match(result)
    .with({ status: 'sent' }, () => 'complete' as const)
    .with({ status: 'failed', isRetryable: true }, () => 'retry' as const)
    .with({ status: 'failed', isRetryable: false }, () => 'discard' as const)
    .exhaustive()
}
```

### Write a public method as a table of contents

```ts title="src/types.ts"
/**
 * The name, description and flags of a command
 */
export type CommandMetaData = {
  commandName: string
  description: string
  flags: { name: string; description: string }[]
}

/**
 * Prints lines to the terminal
 */
export type Logger = { log(message: string): void }
```

```ts title="src/commands/help_command.ts"
import type { CommandMetaData, Logger } from '../types.ts'

/**
 * Prints the help of one command, or a usage hint.
 */
export class HelpCommand {
  /**
   * The command to print the help of
   */
  #command?: CommandMetaData

  /**
   * The logger that prints the help
   */
  #logger: Logger

  /**
   * @param logger - The logger that prints the help
   * @param command - The command to print the help of
   *
   * @example
   * ```ts
   * const help = new HelpCommand(logger, commands.get('make:model'))
   * ```
   */
  constructor(logger: Logger, command?: CommandMetaData) {
    this.#logger = logger
    this.#command = command
  }

  /**
   * Prints the help of the command.
   *
   * @example
   * ```ts
   * await help.run()
   * ```
   */
  async run() {
    /**
     * With no command, print a usage hint
     */
    if (!this.#command) {
      return this.#renderUsageHint()
    }

    this.#renderDescription(this.#command)
    this.#renderUsage(this.#command)
    this.#renderFlags(this.#command)
  }

  /**
   * Prints how to request help for a command.
   */
  #renderUsageHint() {
    this.#logger.log('Run "help <command>" to see the help of a command')
  }

  /**
   * Prints the description of the command.
   */
  #renderDescription(command: CommandMetaData) {
    this.#logger.log(command.commandName)
    command.description.split('\n').forEach((line) => this.#logger.log(`  ${line}`))
    this.#logger.log('')
  }

  /**
   * Prints the usage line of the command.
   */
  #renderUsage(command: CommandMetaData) {
    const options = command.flags.length > 0 ? ' [options]' : ''
    this.#logger.log('Usage:')
    this.#logger.log(`  ${command.commandName}${options}`)
    this.#logger.log('')
  }

  /**
   * Prints each flag of the command.
   */
  #renderFlags(command: CommandMetaData) {
    /**
     * A command with no flags prints no options
     */
    if (command.flags.length === 0) {
      return
    }

    const width = Math.max(...command.flags.map((flag) => flag.name.length)) + 2
    this.#logger.log('Options:')
    command.flags.forEach((flag) => this.#logger.log(`  --${flag.name.padEnd(width)}${flag.description}`))
  }
}
```

### Name a compound condition

```ts title="src/response.ts"
import type { ServerResponse } from 'node:http'

/**
 * Writes the response of one HTTP request.
 */
export class Response {
  /**
   * The Node.js response of the request
   */
  #response: ServerResponse

  /**
   * @param response - The Node.js response of the request
   *
   * @example
   * ```ts
   * const response = new Response(res)
   * ```
   */
  constructor(response: ServerResponse) {
    this.#response = response
  }

  /**
   * Writes the body of the response.
   */
  #writeBody(content: unknown) {
    const hasEmptyBody = content === null || content === undefined || content === ''

    /**
     * An empty body sends the status code only
     */
    if (hasEmptyBody) {
      return this.#response.end()
    }

    this.#response.end(String(content))
  }
}
```

### Write two modes as two methods

```ts title="src/types.ts"
import type { Model } from './model.ts'

/**
 * Writes a model to the database
 */
export type Adapter = { save(model: Model): Promise<void> }

/**
 * Runs the hooks of an event of a model
 */
export type Hooks = { run(event: string, model: Model): Promise<void> }
```

```ts title="src/model.ts"
import type { Adapter, Hooks } from './types.ts'

/**
 * One row of a table, with its attributes.
 */
export class Model {
  /**
   * The adapter that writes the row to the database
   */
  #adapter: Adapter

  /**
   * The hooks that run around a save
   */
  #hooks: Hooks

  /**
   * @param adapter - The adapter that writes the row to the database
   * @param hooks - The hooks that run around a save
   *
   * @example
   * ```ts
   * const user = new Model(adapter, hooks)
   * ```
   */
  constructor(adapter: Adapter, hooks: Hooks) {
    this.#adapter = adapter
    this.#hooks = hooks
  }

  /**
   * Saves the model and runs its hooks.
   *
   * @example
   * ```ts
   * await user.save()
   * ```
   */
  async save() {
    await this.#hooks.run('before:save', this)
    await this.#persistAttributes()
    await this.#hooks.run('after:save', this)
  }

  /**
   * Saves the model without running its hooks.
   *
   * @example
   * ```ts
   * await user.saveQuietly()
   * ```
   */
  async saveQuietly() {
    await this.#persistAttributes()
  }

  /**
   * Writes the attributes of the model to the database.
   */
  async #persistAttributes() {
    await this.#adapter.save(this)
  }
}
```

### Open one member for a subclass

```ts title="src/hash_manager.ts"
/**
 * Makes and caches one hasher for each driver in the config.
 */
export class HashManager {
  /**
   * Returns the cache key of a hasher. A subclass overrides it to share
   * one hasher between names.
   *
   * @param name - The name of the hasher in the config
   *
   * @example
   * ```ts
   * const key = this.makeCacheKey('argon')
   * ```
   */
  protected makeCacheKey(name: string) {
    return name
  }
}
```

### Define a fixed set of values

```ts title="src/response_status.ts"
/**
 * The HTTP status codes, by name
 */
export const ResponseStatus = {
  Ok: 200,
  Created: 201,
  NotFound: 404,
} as const
```

```ts title="src/types.ts"
/**
 * The states of the kernel
 */
export type KernelState = 'idle' | 'booted' | 'running' | 'completed'
```

### Build a result without `reduce`

```ts title="src/mailgun_transport.ts"
/**
 * Sends mail through the Mailgun API.
 */
export class MailgunTransport {
  /**
   * Returns the headers of a message as Mailgun form fields.
   */
  #getHeaders(headers: Record<string, string>) {
    const fields: Record<string, string> = {}
    Object.entries(headers).forEach(([name, value]) => {
      fields[`h:${name}`] = value
    })
    return fields
  }
}
```

### Do work with `await` for each item

```ts title="src/types.ts"
/**
 * One disk with an open connection
 */
export type Disk = { close(): Promise<void> }
```

```ts title="src/disk_manager.ts"
import type { Disk } from './types.ts'

/**
 * Makes and caches one disk for each disk in the config.
 */
export class DiskManager {
  /**
   * The disks made so far, by name
   */
  #disks: Map<string, Disk> = new Map()

  /**
   * Closes the connection of each disk that the manager made.
   */
  async #closeDisks() {
    for (const disk of this.#disks.values()) {
      await disk.close()
    }
  }
}
```
