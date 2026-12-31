/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { RuntimeException } from '@poppinss/exception'
import { streamToText, toServerSentEventsResponse } from '@tanstack/ai'
import type { AgentResult, StreamChunk } from '../types.ts'

/**
 * Stream handle returned by streaming chat and agent runs.
 */
export class AiStream<Output = unknown> implements AsyncIterable<StreamChunk> {
  /** Underlying stream of TanStack AI chunks */
  #chunks: AsyncIterable<StreamChunk>

  /** Controller used to abort the underlying streaming run */
  #abortController: AbortController

  /** Promise that settles with the final AgentResult once the run finishes */
  #done: Promise<AgentResult<Output>>

  /** Whether a consumer has already attached to this stream */
  #consumed = false

  /**
   * @param chunks - Async iterable of TanStack StreamChunks
   * @param abortController - Controller that cancels the underlying run
   * @param done - Promise that settles with the final AgentResult
   *
   * @example
   * ```ts
   * const stream = new AiStream(chunks, abortController, done)
   * ```
   */
  constructor(
    chunks: AsyncIterable<StreamChunk>,
    abortController: AbortController,
    done: Promise<AgentResult<Output>>
  ) {
    this.#chunks = chunks
    this.#abortController = abortController
    this.#done = done
    this.#done.catch(() => {})
  }

  /**
   * Resolves to the final AgentResult once the stream completes.
   * Drains the stream automatically if it has not been consumed yet.
   *
   * @example
   * ```ts
   * const result = await stream.result()
   * ```
   */
  async result(): Promise<AgentResult<Output>> {
    if (!this.#consumed) {
      try {
        await streamToText(this)
      } catch {
        /**
         * Terminal errors are surfaced through #done
         */
      }
    }

    return this.#done
  }

  /**
   * Iterates raw TanStack StreamChunks directly.
   *
   * @example
   * ```ts
   * for await (const chunk of stream) {
   *   if (chunk.type === 'TEXT_MESSAGE_CONTENT') process.stdout.write(chunk.delta)
   * }
   * ```
   */
  [Symbol.asyncIterator](): AsyncIterator<StreamChunk> {
    this.#claim()
    return this.#chunks[Symbol.asyncIterator]()
  }

  /**
   * Returns a standard Web Response formatted as Server-Sent Events (`text/event-stream`).
   *
   * @param init - Optional Web Response initialization options
   *
   * @example
   * ```ts
   * return stream.toSseResponse({ status: 200 })
   * ```
   */
  toSseResponse(init?: ResponseInit): Response {
    this.#claim()
    return toServerSentEventsResponse(this.#chunks, {
      ...init,
      abortController: this.#abortController,
    })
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
    this.#abortController.abort(reason)
  }

  /** Marks the stream as consumed and rejects a second consumer. */
  #claim(): void {
    if (this.#consumed) {
      throw new RuntimeException('Cannot consume AiStream more than once')
    }

    this.#consumed = true
  }
}
