/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto'
import { addAbortListener } from 'node:events'
import { InvalidArgumentsException } from '@poppinss/exception'
import {
  chat,
  type AnyTextAdapter,
  type ChatMiddleware,
  type StreamChunk,
  type TokenUsage,
} from '@tanstack/ai'
import debug from '../debug.ts'
import { E_AI_PROVIDER_ERROR } from '../errors.ts'
import { aiModelCall } from '../tracing_channels.ts'
import { AiStream } from '../agents/ai_stream.ts'
import type { AgentResult, ChatRunOptions } from '../types.ts'

/**
 * Internal low-level runner thinly wrapping TanStack AI's `chat()` activity.
 */
export class ChatRunner {
  /**
   * Underlying TanStack AI text adapter
   */
  #adapter: AnyTextAdapter

  /**
   * @param adapter - TanStack AI text adapter instance
   *
   * @example
   * ```ts
   * const runner = new ChatRunner(adapter)
   * ```
   */
  constructor(adapter: AnyTextAdapter) {
    /**
     * Reject a missing adapter eagerly before any chat call is attempted
     */
    if (!adapter) {
      throw new InvalidArgumentsException('Invalid chat runner config. Missing "adapter" instance')
    }

    this.#adapter = adapter
  }

  /**
   * Executes a non-streaming chat run and resolves to an AgentResult.
   *
   * @param options - Messages, model options, and cancellation options for the run
   *
   * @example
   * ```ts
   * const result = await runner.run({ messages: [{ role: 'user', content: 'Hello' }] })
   * ```
   */
  run(options: ChatRunOptions): Promise<AgentResult> {
    return this.#start(options, 'run').result()
  }

  /**
   * Executes a streaming chat run and returns an AiStream handle.
   *
   * @param options - Messages, model options, and cancellation options for the run
   *
   * @example
   * ```ts
   * const stream = runner.stream({ messages: [{ role: 'user', content: 'Hello' }] })
   * ```
   */
  stream(options: ChatRunOptions): AiStream {
    return this.#start(options, 'stream')
  }

  /**
   * Starts a chat stream with unified tracing, error handling, and cancellation
   * cleanup shared by both `run()` and `stream()`.
   */
  #start(options: ChatRunOptions, mode: 'run' | 'stream'): AiStream {
    this.#validateOptions(options)

    const isStreaming = mode === 'stream'
    const runId = options.runId ?? randomUUID()
    const threadId = options.threadId
    const provider = options.provider ?? this.#adapter.name
    const model = options.model ?? this.#adapter.model
    const abortController = new AbortController()

    debug(
      '%s chat on "%s" with model "%s" (runId: %s)',
      isStreaming ? 'streaming' : 'running',
      provider,
      model,
      runId
    )

    const { chunks, done } = options.signal?.aborted
      ? this.#createAbortedStream(options.signal.reason, abortController, runId)
      : this.#createChatStream(options, { runId, threadId, provider, model, abortController })

    const tracedDone = aiModelCall.hasSubscribers
      ? aiModelCall.tracePromise(() => done, {
          operation: 'chat',
          runId,
          threadId,
          provider,
          model,
          streaming: isStreaming,
        })
      : done

    return new AiStream(chunks, abortController, tracedDone)
  }

  /**
   * Validates chat run options before starting a run.
   */
  #validateOptions(options: ChatRunOptions): void {
    const hasNoMessages = !Array.isArray(options?.messages) || options.messages.length === 0
    if (hasNoMessages) {
      throw new InvalidArgumentsException('Invalid chat run options. Missing "messages" array')
    }

    const hasInvalidTimeout = options.timeoutMs !== undefined && options.timeoutMs <= 0
    if (hasInvalidTimeout) {
      throw new InvalidArgumentsException(
        'Invalid chat run options. "timeoutMs" must be greater than 0'
      )
    }
  }

  /**
   * Creates an already-rejected stream when the caller's signal is aborted before start.
   */
  #createAbortedStream(
    reason: unknown,
    abortController: AbortController,
    runId: string
  ): { chunks: AsyncIterable<StreamChunk>; done: Promise<AgentResult> } {
    debug('chat run "%s" already aborted before start', runId)
    abortController.abort(reason)

    const chunks: AsyncIterable<StreamChunk> = {
      async *[Symbol.asyncIterator]() {
        throw reason
      },
    }

    return { chunks, done: Promise.reject<AgentResult>(reason) }
  }

  /**
   * Wires abort signals, creates the single collector middleware, and starts TanStack `chat()`.
   */
  #createChatStream(
    options: ChatRunOptions,
    context: {
      runId: string
      threadId: string | undefined
      provider: string
      model: string
      abortController: AbortController
    }
  ): { chunks: AsyncIterable<StreamChunk>; done: Promise<AgentResult> } {
    const { runId, threadId, provider, model, abortController } = context

    const signals: AbortSignal[] = []
    if (options.signal) {
      signals.push(options.signal)
    }
    if (options.timeoutMs !== undefined) {
      signals.push(AbortSignal.timeout(options.timeoutMs))
    }

    const linked = signals.length > 0 ? AbortSignal.any(signals) : undefined
    const abortListener = linked
      ? addAbortListener(linked, () => abortController.abort(linked.reason))
      : undefined
    const isRunAborted = () => abortController.signal.aborted || Boolean(linked?.aborted)
    const dispose = () => abortListener?.[Symbol.dispose]()

    const state = {
      text: '',
      steps: 0,
      finishReason: null as string | null,
      isAborted: false,
      usage: undefined as TokenUsage | undefined,
    }

    const toResult = (): AgentResult => ({
      status: state.isAborted ? 'aborted' : 'completed',
      runId,
      threadId,
      text: state.text,
      output: undefined,
      usage: state.usage ?? { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      steps: state.steps,
      finishReason: state.finishReason,
      provider,
      model,
    })

    const { promise: done, resolve, reject } = Promise.withResolvers<AgentResult>()

    const middleware: ChatMiddleware = {
      name: 'adonisjs-ai-collector',
      onIteration: () => {
        state.steps += 1
      },
      onUsage: (_ctx, usage) => {
        if (!state.usage) {
          state.usage = { ...usage }
          return
        }
        state.usage.promptTokens += usage.promptTokens
        state.usage.completionTokens += usage.completionTokens
        state.usage.totalTokens += usage.totalTokens
      },
      onFinish: (_ctx, info) => {
        state.finishReason = info.finishReason
        state.text = info.content
        dispose()
        resolve(toResult())
      },
      onAbort: (ctx) => {
        state.isAborted = true
        state.text = ctx.accumulatedContent
        dispose()
        resolve(toResult())
      },
      onError: (_ctx, info) => {
        dispose()
        reject(this.#wrapError(info.error, provider, isRunAborted()))
      },
    }

    let chunks: AsyncIterable<StreamChunk>
    try {
      chunks = chat({
        adapter: this.#adapter,
        messages: options.messages,
        threadId: threadId ?? randomUUID(),
        runId,
        abortController,
        debug: false,
        stream: true,
        middleware: [middleware],
        ...(options.systemPrompts ? { systemPrompts: options.systemPrompts } : {}),
        ...(options.modelOptions !== undefined ? { modelOptions: options.modelOptions } : {}),
      })
    } catch (error) {
      dispose()
      throw error
    }

    return { chunks, done }
  }

  /**
   * Wraps provider errors in E_AI_PROVIDER_ERROR while preserving AbortError unchanged.
   */
  #wrapError(error: unknown, provider: string, isAborted: boolean): unknown {
    if (isAborted) {
      return error
    }

    if (error instanceof E_AI_PROVIDER_ERROR) {
      return error
    }

    return new E_AI_PROVIDER_ERROR([provider], { cause: error })
  }
}
