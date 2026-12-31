# Debugging

## Contents

Read when writing or changing a feature of a library package, to give the feature its debug log, or when turning on the debug log to find the cause of a bug.

- Add debug logs to a feature, a driver or a method
- Turn on the debug log to find the cause of a bug

## Recommended Defaults

- Add `obug` to the `dependencies` of the package.
- Create the logger of the package in `src/debug.ts`.
- Create the logger with `createDebug` from `obug`.
- Name the logger `<scope>:<package>`, such as `adonisjs:hash`.
- Export the logger as the default export of `src/debug.ts`.
- Give no other file of `src/` a default export.
- Import the logger from `src/debug.ts` in each file that writes a debug log.
- Put a debug call inside `if (debug.enabled)` when its arguments take work to build, such as a `JSON.stringify` or a loop.
- Turn the log on with the `DEBUG` environment variable, such as `DEBUG=adonisjs:hash`.

## Avoid By Default

- Do not build the arguments of a debug call when they take work and the log is off, such as `debug('bindings %O', [...this.#bindings.keys()])`. Use `if (debug.enabled) { debug('bindings %O', [...this.#bindings.keys()]) }`.

## Invalid Patterns

- Do not use `debuglog` from `node:util`. Use `createDebug` from `obug`. On Bun, `debuglog` gives `debug.enabled` as `undefined`. On workerd, the log of `debuglog` is always on.
- Do not write a debug log with `console.log`, such as `console.log('creating hash manager')`. Use `debug('creating hash manager')` with the logger of `src/debug.ts`.

## Recipes

The recipes leave out the license header of the file.

### Create the logger of the package

Install `obug` with the package manager of the project.

```sh
npm install obug
```

```ts title="src/debug.ts"
import { createDebug } from 'obug'

export default createDebug('adonisjs:hash')
```

### Write a debug log

```ts title="src/hash_manager.ts"
import debug from './debug.ts'

export class HashManager {
  #defaultHasher: string

  constructor(defaultHasher: string) {
    this.#defaultHasher = defaultHasher
    debug('creating hash manager with default "%s"', defaultHasher)
  }
}
```

### Guard a debug call that takes work

```ts title="src/resolver.ts"
import debug from './debug.ts'

export class Resolver {
  #bindings: Map<string, () => unknown> = new Map()

  resolve(binding: string) {
    if (debug.enabled) {
      debug('resolving "%s" from %O', binding, [...this.#bindings.keys()])
    }

    return this.#bindings.get(binding)?.() ?? null
  }
}
```

### Turn the log on

```sh
DEBUG=adonisjs:hash npm test
```
