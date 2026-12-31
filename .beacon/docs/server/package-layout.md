# Package layout

## Contents

Read when starting a library package, changing its exports, or adding a folder or a file to its `src/`.

- Start a new package
- Add or change an export of the package
- Add a folder or a file to `src/`

## Recommended Defaults

- Put each exported type in `src/types.ts`.
- Split the types of a large package into `src/types/<area>.ts`, with `src/types/main.ts` as the entry.
- Export the types as the `./types` subpath in `package.json`, so the consumer imports them from `<package>/types`.
- Export each class and function of the root `index.ts` by name.
- Export a module of constants as a namespace, such as `export * as errors from './src/errors.ts'`.
- Give a part that only some consumers need its own subpath in `exports` of `package.json`: each driver, the factories, each plugin of a test runner, and a tool that few consumers use.
- Name the entry file of a folder `main.ts`. It holds the main class of the folder, or it exports the public parts of the folder.
- Re-export the types and helpers that the consumer needs from a wrapped package. A package is wrapped when the consumer works with its objects or types through the public API of this package. The consumer then imports only from this package.

## Valid Alternatives

- Use `export * from '<wrapped package>'` in the root `index.ts` when the consumer needs most of the exports of the wrapped package, such as `export * from 'flydrive'` in `@adonisjs/drive`.

## Avoid By Default

- Do not export a type from a file other than `src/types.ts` or a file of `src/types/`, such as `export type HashConfig = …` in `src/hash.ts`. Use `src/types.ts`, and import the type from there.
- Do not make the consumer install the wrapped package to get one of its types, such as `import type { LockStore } from '@verrou/core/types'` in the consumer. Use `export type * from '@verrou/core/types'` in `src/types.ts`.
- Do not re-export from a package that this package uses only inside its own code, such as `export * from 'emittery'` in `@adonisjs/events`. It is a dependency, and not a wrapped package. Use `import Emittery from 'emittery'` in a file of `src/`, and export only your own `Emitter` from the root `index.ts`.

## Invalid Patterns

- Do not name the entry file of a folder `index.ts`. Use `main.ts`. Only the package root has `index.ts`.
- Do not re-export a module of your own package flat in the root `index.ts`, such as `export * from './src/hash.ts'`. Use `export { Hash } from './src/hash.ts'`.

## Recipes

The recipes leave out the license header of the file.

### Name each export of the root `index.ts`

```ts title="index.ts"
export { Hash } from './src/hash.ts'
export { HashManager } from './src/hash_manager.ts'
export { defineConfig, drivers } from './src/define_config.ts'
export * as errors from './src/errors.ts'
```

### Give each optional part a subpath

```json title="package.json"
{
  "exports": {
    ".": "./build/index.js",
    "./types": "./build/src/types.js",
    "./factories": "./build/factories/main.js",
    "./plugins/api_client": "./build/src/plugins/api_client.js",
    "./drivers/argon": "./build/src/drivers/argon.js",
    "./drivers/bcrypt": "./build/src/drivers/bcrypt.js"
  }
}
```

### Split the types of a large package

```ts title="src/types/main.ts"
export type * from './request.ts'
export type * from './response.ts'
export type * from './router.ts'
```

```json title="package.json"
{
  "exports": {
    "./types": "./build/src/types/main.js"
  }
}
```

### Re-export the types of a wrapped package

```ts title="src/types.ts"
export type * from '@verrou/core/types'
```
