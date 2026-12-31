# Cancellation

## Contents

Read when writing or changing a method of a library package that waits on a network, a timer, a child process, a stream or a file, or when a consumer reports that they cannot stop a call of the package.

- Write or change a method that waits on a network call, a timer, a retry, a child process, a stream or a file
- Fix a call that a consumer cannot stop, such as a call that hangs, or work that goes on after the client has left

## Recommended Defaults

- Accept an `AbortSignal` in a public method that waits on something outside the process: a call to a vendor API, a wait or a retry, a child process, a stream or a file.
- Take the signal as `signal?: AbortSignal` in the options object, which is the last argument of the method.
- Pass the signal to each inner call that accepts one, such as `fetch`, `setTimeout` from `node:timers/promises`, `spawn`, `pipeline`, the reads of `node:fs/promises` and `once` from `node:events`.
- Call `signal?.throwIfAborted()` at the start of each pass of a loop.
- Let the abort error reach the caller as it is. When a `catch` wraps the errors of an inner call, throw the error again unchanged when `signal?.aborted` is `true`.

## Valid Alternatives

- Accept a `timeoutMs` option as well when most callers need a time limit. Join it with the signal of the caller through `AbortSignal.any`, with only the signals that are set.

## Avoid By Default

- Do not accept a signal in CPU work that runs in one call, such as hashing, or in short work in memory. It cannot stop halfway. Use `make(value: string)`, with no options.
- Do not take the signal as a separate argument, such as `send(message, signal)`. Use `send(message, { signal })`.

## Invalid Patterns

- Do not leave the signal unused in an inner call, such as `fetch(url)` in a method that accepts a signal. Use `fetch(url, { signal })`.
- Do not sleep with `new Promise((resolve) => setTimeout(resolve, delay))` in a method that accepts a signal. Use `await setTimeout(delay, undefined, { signal })` from `node:timers/promises`.
- Do not catch the abort error and return a value, such as `catch { return null }`. Use `catch (error) { if (signal?.aborted) { throw error } return null }`.
- Do not wrap the abort error in a branded error, such as `throw new E_WEBHOOK_NOT_DELIVERED([url], { cause: error })` for each error. Use `if (signal?.aborted) { throw error }` before the wrap.

## Recipes

The recipes leave out the license header of the file. Each `src/types.ts` block adds to the same file.

### Pass the signal to an inner call

```ts title="src/types.ts"
export type CancelOptions = {
  signal?: AbortSignal
}
```

```ts title="src/disk.ts"
import { pipeline } from 'node:stream/promises'
import { createReadStream, createWriteStream } from 'node:fs'
import type { CancelOptions } from './types.ts'

export class Disk {
  copy(source: string, destination: string, options: CancelOptions = {}) {
    return pipeline(createReadStream(source), createWriteStream(destination), {
      signal: options.signal,
    })
  }
}
```

### Throw the abort error again before a wrap

```ts title="src/errors.ts"
import { createError } from '@poppinss/exception'

export const E_WEBHOOK_NOT_DELIVERED = createError<[url: string]>(
  'Unable to deliver the webhook to "%s"',
  'E_WEBHOOK_NOT_DELIVERED'
)
```

```ts title="src/webhook_sender.ts"
import { E_WEBHOOK_NOT_DELIVERED } from './errors.ts'
import type { CancelOptions } from './types.ts'

export class WebhookSender {
  async deliver(url: string, payload: Record<string, unknown>, options: CancelOptions = {}) {
    try {
      return await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: options.signal,
      })
    } catch (error) {
      if (options.signal?.aborted) {
        throw error
      }

      throw new E_WEBHOOK_NOT_DELIVERED([url], { cause: error })
    }
  }
}
```

### Check the signal in a retry loop

```ts title="src/types.ts"
export type LockStore = {
  save(key: string, owner: string, options?: CancelOptions): Promise<boolean>
}
```

```ts title="src/lock.ts"
import { setTimeout } from 'node:timers/promises'
import type { CancelOptions, LockStore } from './types.ts'

export class Lock {
  #store: LockStore

  #key: string

  #owner: string

  constructor(store: LockStore, key: string, owner: string) {
    this.#store = store
    this.#key = key
    this.#owner = owner
  }

  async acquire(options: CancelOptions = {}) {
    while (true) {
      options.signal?.throwIfAborted()

      const isAcquired = await this.#store.save(this.#key, this.#owner, options)

      if (isAcquired) {
        return
      }

      await setTimeout(250, undefined, { signal: options.signal })
    }
  }
}
```

### Accept a timeout as well

```ts title="src/types.ts"
export type TimeoutOptions = {
  signal?: AbortSignal
  timeoutMs?: number
}
```

```ts title="src/http_client.ts"
import type { TimeoutOptions } from './types.ts'

export class HttpClient {
  get(url: string, options: TimeoutOptions = {}) {
    const signals: AbortSignal[] = []

    if (options.signal) {
      signals.push(options.signal)
    }

    if (options.timeoutMs) {
      signals.push(AbortSignal.timeout(options.timeoutMs))
    }

    return fetch(url, { signal: AbortSignal.any(signals) })
  }
}
```

### Test that a call stops on abort

```ts title="tests/lock.spec.ts"
import { test } from '@japa/runner'
import { Lock } from '../src/lock.ts'

test.group('Lock', () => {
  test('stop waiting when the signal is aborted', async ({ assert }) => {
    const store = { save: async () => false }
    const lock = new Lock(store, 'orders:42', 'worker-1')

    await assert.rejects(
      () => lock.acquire({ signal: AbortSignal.abort() }),
      'This operation was aborted'
    )
  })
})
```
