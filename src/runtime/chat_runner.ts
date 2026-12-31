/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto'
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
  /** Underlying TanStack AI text adapter */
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
    if (!adapter) {
      throw new InvalidArgumentsException('Invalid chat runner config. Missing "adapter" instance')
    }

    this.#adapter = adapter
  }

  /**
   * Executes a non-streaming chat run and resolves to an AgentResult.
   *
   * @param options - Messages, limits, and cancellation options for the run
   *
   * @example
   * ```ts
   * const result = await runner.run({ messages: [{ role: 'user', content: 'Hello' }] })
   * ```
   */
  run(options: ChatRunOptions): Promise<AgentResult> {
    const run = this.#prepareRun(options)
    options.signal?.throwIfAborted()

    debug('running chat on "%s" with model "%s" (runId: %s)', run.provider, run.model, run.runId)

    const execute = async (): Promise<AgentResult> => {
      try {
        const res = await chat({ ...run.chatOptions, middleware: [run.middleware], stream: false })

        run.state.loopStopped = res.chunks.some(
          (chunk) => chunk.type === 'RUN_FINISHED' && chunk.metadata?.tanstack?.loopStopped === true
        )
        if (!run.state.text && res.text) {
          run.state.text = res.text
        }

        return run.toResult()
      } catch (error) {
        throw this.#wrapError(error, run.provider, run.abortController.signal)
      } finally {
        run.cleanupAbort()
      }
    }

    if (aiModelCall.hasSubscribers) {
      return aiModelCall.tracePromise(execute, {
        operation: 'chat',
        runId: run.runId,
        threadId: run.threadId,
        provider: run.provider,
        model: run.model,
        streaming: false,
      })
    }

    return execute()
  }

  /**
   * Executes a streaming chat run and returns an AiStream handle.
   *
   * @param options - Messages, limits, and cancellation options for the run
   *
   * @example
   * ```ts
   * const stream = runner.stream({ messages: [{ role: 'user', content: 'Hello' }] })
   * ```
   */
  stream(options: ChatRunOptions): AiStream {
    const run = this.#prepareRun(options)

    debug('streaming chat on "%s" with model "%s" (runId: %s)', run.provider, run.model, run.runId)

    const { promise: rawResult, resolve, reject } = Promise.withResolvers<AgentResult>()
    const result = aiModelCall.hasSubscribers
      ? aiModelCall.tracePromise(() => rawResult, {
          operation: 'chat',
          runId: run.runId,
          threadId: run.threadId,
          provider: run.provider,
          model: run.model,
          streaming: true,
        })
      : rawResult

    const wrapError = this.#wrapError.bind(this)

    const iterate = async function* (): AsyncGenerator<StreamChunk> {
      let hasSettled = false
      let runError: unknown

      try {
        for await (const chunk of chat({
          ...run.chatOptions,
          middleware: [run.middleware],
          stream: true,
        })) {
          if (chunk.type === 'TEXT_MESSAGE_CONTENT') {
            run.state.streamedText += chunk.delta
          }
          if (chunk.type === 'RUN_FINISHED' && chunk.metadata?.tanstack?.loopStopped === true) {
            run.state.loopStopped = true
          }
          if (chunk.type === 'RUN_ERROR') {
            const cause = run.state.capturedError ?? new Error(chunk.message)
            runError = wrapError(cause, run.provider, run.abortController.signal)
            continue
          }

          yield chunk
        }

        if (runError !== undefined) {
          hasSettled = true
          reject(runError)
          throw runError
        }

        hasSettled = true
        resolve(run.toResult())
      } catch (error) {
        const wrapped = wrapError(error, run.provider, run.abortController.signal)
        if (!hasSettled) {
          hasSettled = true
          reject(wrapped)
        }
        throw wrapped
      } finally {
        run.cleanupAbort()

        /** Abort and settle when the consumer exits iteration early via break/return */
        if (!hasSettled) {
          run.state.wasAborted = true
          run.abortController.abort()
          resolve(run.toResult())
        }
      }
    }

    return new AiStream(iterate(), run.abortController, result)
  }

  /** Validates options and prepares TanStack chat config, abort link, and collector middleware. */
  #prepareRun(options: ChatRunOptions) {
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

    const runId = options.runId ?? randomUUID()
    const threadId = options.threadId
    const provider = options.provider ?? this.#adapter.name
    const model = options.model ?? this.#adapter.model
    const abortController = new AbortController()
    const signals = [
      options.signal,
      options.timeoutMs !== undefined ? AbortSignal.timeout(options.timeoutMs) : undefined,
    ].filter((signal): signal is AbortSignal => signal !== undefined)

    let cleanupAbort = () => {}
    if (signals.length > 0) {
      const linked = signals.length === 1 ? signals[0] : AbortSignal.any(signals)
      const onAbort = () => abortController.abort(linked.reason)
      if (linked.aborted) {
        onAbort()
      }
      if (!linked.aborted) {
        linked.addEventListener('abort', onAbort, { once: true })
        cleanupAbort = () => linked.removeEventListener('abort', onAbort)
      }
    }

    const state = {
      text: '',
      streamedText: '',
      steps: 0,
      finishReason: null as string | null,
      loopStopped: false,
      wasAborted: false,
      capturedError: undefined as unknown,
      usage: undefined as TokenUsage | undefined,
    }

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
      },
      onAbort: () => {
        state.wasAborted = true
      },
      onError: (_ctx, info) => {
        state.capturedError = info.error
      },
    }

    const modelOptions: Record<string, unknown> = {}
    if (options.temperature !== undefined) modelOptions.temperature = options.temperature
    if (options.maxTokens !== undefined) modelOptions.maxTokens = options.maxTokens

    const chatOptions = {
      adapter: this.#adapter,
      messages: options.messages,
      threadId: threadId ?? randomUUID(),
      runId,
      abortController,
      debug: false as const,
      ...(options.systemPrompts ? { systemPrompts: options.systemPrompts } : {}),
      ...(Object.keys(modelOptions).length > 0 ? { modelOptions } : {}),
    }

    const toResult = (): AgentResult => ({
      status: state.wasAborted ? 'aborted' : 'completed',
      runId,
      threadId,
      text: state.text || state.streamedText,
      output: undefined,
      usage: state.usage ?? { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      steps: state.steps,
      finishReason: state.finishReason,
      loopStopped: state.loopStopped,
      provider,
      model,
    })

    return {
      runId,
      threadId,
      provider,
      model,
      abortController,
      cleanupAbort,
      state,
      middleware,
      chatOptions,
      toResult,
    }
  }

  /** Wraps provider errors in E_AI_PROVIDER_ERROR while preserving AbortError unchanged. */
  #wrapError(error: unknown, provider: string, signal: AbortSignal): unknown {
    if (signal.aborted) {
      return error
    }

    if (error instanceof E_AI_PROVIDER_ERROR) {
      return error
    }

    return new E_AI_PROVIDER_ERROR([provider], { cause: error })
  }
}
