# Tracing

## Contents

Read when a public method or a handler of a library package does I/O or can fail, and must show as a span, or when a consumer asks to see the work of the package in a monitoring tool.

- Write or change a public method or a handler that does I/O or can fail
- Make the work of the package show in OpenTelemetry or another monitoring tool

## Recommended Defaults

- Trace each public method that does I/O, or that takes a varying amount of time and can fail, such as a network call, a query or a read from disk.
- Trace each handler that processes a request or a message.
- Trace only at the level of this package. Trace the logical operation, such as a query, and leave the network call under it to the package that makes it.
- Create each tracing channel with `tracingChannel` from `node:diagnostics_channel`.
- Keep the tracing channels of the package in `src/tracing_channels.ts`.
- Name each tracing channel `<scope>.<area>.<action>`, such as `adonisjs.command.exec`.
- Put the type of the data of each trace in `src/types.ts`.
- Export the tracing channels from the root `index.ts` as `export * as tracingChannels from './src/tracing_channels.ts'`.
- Check `hasSubscribers` of the channel before each trace. When it is `true`, run the operation through the channel. When it is `false`, call the operation directly.
- Use `tracePromise` for an operation that returns a promise. Use `traceSync` for an operation that does not.
- On Bun, support only the releases that include the fix of oven-sh/bun#49415. Before that fix, `hasSubscribers` of a tracing channel is `undefined` on Bun.

## Avoid By Default

- Do not build the data of a trace when nothing listens, such as `channel.tracePromise(fn, { route })` with no check. Use `channel.hasSubscribers ? channel.tracePromise(fn, { route }) : fn()`.

## Invalid Patterns

- Do not trace a step inside a traced operation, such as `serializeChannel.traceSync(() => serialize(row))` inside a traced query. Use `debug('serializing row %O', row)` from `src/debug.ts`.
- Do not trace pure computation, a getter or a format of a value, such as `formatChannel.traceSync(() => formatBytes(size))`. Use `formatBytes(size)`.
- Do not trace a package that is a thin wrapper of another package whose calls are already traced, such as a channel around each `redis.get(key)` of a wrapper of `ioredis`. Use `redis.get(key)` with no channel.
- Do not pass the channel name as a type parameter, such as `tracingChannel<'adonisjs.command.exec', CommandTracingData>(…)`. It does not type-check with `@types/node` 26. Use `tracingChannel<CommandTracingData>('adonisjs.command.exec')`.
- Do not create a tracing channel with `diagnostics_channel.channel()`. It has no start and end events. Use `diagnostics_channel.tracingChannel()`.

## Recipes

The recipes leave out the license header of the file.

### Create a tracing channel

```ts title="src/types.ts"
export type Command = {
  commandName: string
  run(): Promise<void>
}

export type CommandTracingData = {
  commandName: string
}
```

```ts title="src/tracing_channels.ts"
import diagnostics_channel from 'node:diagnostics_channel'
import type { CommandTracingData } from './types.ts'

export const commandExec = diagnostics_channel.tracingChannel<CommandTracingData>('adonisjs.command.exec')
```

```ts title="index.ts"
export * as tracingChannels from './src/tracing_channels.ts'
```

### Trace an operation only when a consumer listens

```ts title="src/execute_command.ts"
import { commandExec } from './tracing_channels.ts'
import type { Command } from './types.ts'

export function executeCommand(command: Command) {
  if (commandExec.hasSubscribers) {
    return commandExec.tracePromise(() => command.run(), { commandName: command.commandName })
  }

  return command.run()
}
```
