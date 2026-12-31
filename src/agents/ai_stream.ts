/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { RuntimeException } from '@poppinss/exception'
import type { AgentResult, AiStreamEvent, AiStreamOptions } from '../types.ts'

/**
 * Stream handle returned by streaming chat and agent runs.
 * Implements AsyncIterable for normalized events, resolves `.result` to the
 * final AgentResult, converts to a Web SSE Response, and supports cancellation.
 */
export class AiStream<Output = unknown> implements AsyncIterable<AiStreamEvent<Output>> {
  /**
   * Internal runtime callbacks backing this stream
   */
  #options: AiStreamOptions<Output>

  /**
   * Whether a consumer has already attached to this stream
   */
  #hasConsumer = false

  /**
   * Whether a background drain microtask has been scheduled for `.result`
   */
  #isDrainScheduled = false

  /**
   * @param options - Runtime callbacks that drive the stream
   *
   * @example
   * ```ts
   * const stream = new AiStream({
   *   createEventStream,
   *   createSseResponse,
   *   getResult,
   *   abort,
   * })
   * ```
   */
  constructor(options: AiStreamOptions<Output>) {
    this.#options = options
  }

  /**
   * Resolves to the final AgentResult once the stream completes.
   * Awaiting `.result` without iterating drains the stream automatically.
   *
   * @example
   * ```ts
   * const result = await stream.result
   * ```
   */
  get result(): Promise<AgentResult<Output>> {
    const shouldScheduleDrain = !this.#hasConsumer && !this.#isDrainScheduled

    /**
     * Defer background draining to a microtask so callers who read `.result`
     * right before starting `for await` or `.toSseResponse()` can still attach
     */
    if (shouldScheduleDrain) {
      this.#isDrainScheduled = true
      queueMicrotask(() => {
        void this.#drainInBackground()
      })
    }

    return this.#options.getResult()
  }

  /**
   * Iterates normalized AdonisJS AI stream events.
   *
   * @example
   * ```ts
   * for await (const event of stream) {
   *   if (event.type === 'text') {
   *     process.stdout.write(event.delta)
   *   }
   * }
   * ```
   */
  [Symbol.asyncIterator](): AsyncIterator<AiStreamEvent<Output>> {
    this.#claimConsumer()
    return this.#options.createEventStream()[Symbol.asyncIterator]()
  }

  /**
   * Returns a standard Web Response formatted as Server-Sent Events
   * (`Content-Type: text/event-stream`).
   *
   * @param init - Optional Web Response initialization options
   *
   * @example
   * ```ts
   * return stream.toSseResponse({ status: 200 })
   * ```
   */
  toSseResponse(init?: ResponseInit): Response {
    this.#claimConsumer()
    return this.#options.createSseResponse(init)
  }

  /**
   * Aborts the underlying streaming run.
   *
   * @param reason - Optional abort reason passed to the AbortController
   *
   * @example
   * ```ts
   * stream.abort()
   * ```
   */
  abort(reason?: unknown): void {
    this.#options.abort(reason)
  }

  /**
   * Marks the stream as consumed and rejects a second consumer.
   */
  #claimConsumer(): void {
    /**
     * A stream can only be consumed once by iteration or SSE encoding
     */
    if (this.#hasConsumer) {
      throw new RuntimeException('Cannot consume AiStream more than once')
    }

    this.#hasConsumer = true
  }

  /**
   * Drains the event stream when a caller awaits `.result` without iterating.
   */
  async #drainInBackground(): Promise<void> {
    /**
     * Another consumer attached before the microtask fired
     */
    if (this.#hasConsumer) {
      return
    }

    this.#hasConsumer = true

    try {
      const iterator = this.#options.createEventStream()[Symbol.asyncIterator]()
      while (true) {
        const next = await iterator.next()
        if (next.done) {
          break
        }
      }
    } catch {
      /**
       * Terminal errors are surfaced through `.result`
       */
    }
  }
}
