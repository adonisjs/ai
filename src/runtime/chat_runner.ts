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
  combineStrategies,
  maxIterations,
  toServerSentEventsResponse,
  untilFinishReason,
  type AnyTextAdapter,
  type ChatMiddleware,
  type ModelMessage,
  type StreamChunk,
} from '@tanstack/ai'
import debug from '../debug.ts'
import { E_AI_PROVIDER_ERROR } from '../errors.ts'
import { aiModelCall } from '../tracing_channels.ts'
import { AiStream } from '../agents/ai_stream.ts'
import type {
  AgentResult,
  AiStreamEvent,
  ChatRunOptions,
  InterruptRecord,
  RunStatus,
  TokenUsage,
} from '../types.ts'

/**
 * Mutable metadata accumulated during a single chat execution
 */
interface RunAccumulator {
  runId: string
  threadId: string | undefined
  provider: string
  model: string
  text: string
  streamedText: string
  steps: number
  finishReason: string | null
  loopStopped: boolean
  wasAborted: boolean
  interrupts: InterruptRecord[]
  usage: TokenUsage
  capturedError?: unknown
}

/**
 * Settlement state for a streaming run's final result
 */
type StreamSettlement =
  | { status: 'pending' }
  | { status: 'resolved'; value: AgentResult }
  | { status: 'rejected'; error: unknown }

/**
 * Internal low-level runner wrapping TanStack AI's `chat()` activity.
 * Normalizes non-streaming and streaming runs into AdonisJS-owned
 * `AgentResult` and `AiStream` contracts without leaking TanStack types.
 */
export class ChatRunner {
  /**
   * Underlying TanStack AI text adapter used to execute model calls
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
     * Require a valid adapter instance at construction time
     */
    if (!adapter) {
      throw new InvalidArgumentsException('Invalid chat runner config. Missing "adapter" instance')
    }

    this.#adapter = adapter
  }

  /**
   * Executes a non-streaming chat run and resolves to a normalized AgentResult.
   *
   * @param options - Messages, limits, and cancellation options for the run
   *
   * @example
   * ```ts
   * const result = await runner.run({
   *   messages: [{ role: 'user', content: 'Hello' }],
   * })
   * ```
   */
  run(options: ChatRunOptions): Promise<AgentResult> {
    this.#validateOptions(options)
    options.signal?.throwIfAborted()

    const identity = this.#resolveRunIdentity(options)
    debug(
      'running chat on provider "%s" with model "%s" (runId: %s)',
      identity.provider,
      identity.model,
      identity.runId
    )

    /**
     * Publish diagnostics_channel trace only when a subscriber is listening
     */
    if (aiModelCall.hasSubscribers) {
      return aiModelCall.tracePromise(() => this.#executeRun(options, identity), {
        operation: 'chat',
        runId: identity.runId,
        threadId: identity.threadId,
        provider: identity.provider,
        model: identity.model,
        streaming: false,
      })
    }

    return this.#executeRun(options, identity)
  }

  /**
   * Executes a streaming chat run and returns an AiStream handle.
   *
   * @param options - Messages, limits, and cancellation options for the run
   *
   * @example
   * ```ts
   * const stream = runner.stream({
   *   messages: [{ role: 'user', content: 'Hello' }],
   * })
   * ```
   */
  stream(options: ChatRunOptions): AiStream {
    this.#validateOptions(options)

    const identity = this.#resolveRunIdentity(options)
    debug(
      'streaming chat on provider "%s" with model "%s" (runId: %s)',
      identity.provider,
      identity.model,
      identity.runId
    )

    const abortLink = this.#createAbortLink(options)
    const accumulator = this.#createAccumulator(identity)
    const middleware = this.#createCollectorMiddleware(accumulator)
    const settlement = this.#createStreamSettlement()

    const runTrackedRawChunks = (shouldThrowOnRunError: boolean): AsyncIterable<StreamChunk> => {
      return this.#consumeStreamingChunks({
        options,
        identity,
        abortLink,
        accumulator,
        middleware,
        shouldThrowOnRunError,
        onResolve: settlement.resolve,
        onReject: settlement.reject,
      })
    }

    const createEventStream = (): AsyncIterable<AiStreamEvent> => {
      return this.#mapToStreamEvents(runTrackedRawChunks(true), accumulator, identity, () => {
        return this.#buildResult(accumulator)
      })
    }

    const createSseResponse = (init?: ResponseInit): Response => {
      return toServerSentEventsResponse(runTrackedRawChunks(false), {
        ...init,
        abortController: abortLink.abortController,
      })
    }

    return new AiStream({
      createEventStream,
      createSseResponse,
      getResult: settlement.getResult,
      abort: (reason?: unknown) => {
        abortLink.abortController.abort(reason)
      },
    })
  }

  /**
   * Executes the non-streaming TanStack chat call and normalizes the result.
   */
  async #executeRun(
    options: ChatRunOptions,
    identity: {
      runId: string
      threadId: string | undefined
      wireThreadId: string
      provider: string
      model: string
    }
  ): Promise<AgentResult> {
    const abortLink = this.#createAbortLink(options)
    const accumulator = this.#createAccumulator(identity)
    const middleware = this.#createCollectorMiddleware(accumulator)

    try {
      const chatResult = await chat({
        ...this.#buildTanStackOptions(options, identity, abortLink.abortController),
        stream: false,
        middleware: [middleware],
      })

      /**
       * Inspect emitted chunks for loopStopped and HITL interrupt outcomes
       */
      chatResult.chunks.forEach((chunk) => {
        this.#observeChunkMetadata(chunk, accumulator)
      })

      if (!accumulator.text && chatResult.text) {
        accumulator.text = chatResult.text
      }

      return this.#buildResult(accumulator)
    } catch (error) {
      throw this.#normalizeError(error, identity.provider, abortLink.abortController.signal)
    } finally {
      abortLink.cleanup()
    }
  }

  /**
   * Consumes raw TanStack stream chunks while tracking metadata, tracing, and errors.
   */
  async *#consumeStreamingChunks(params: {
    options: ChatRunOptions
    identity: {
      runId: string
      threadId: string | undefined
      wireThreadId: string
      provider: string
      model: string
    }
    abortLink: { abortController: AbortController; cleanup: () => void }
    accumulator: RunAccumulator
    middleware: ChatMiddleware
    shouldThrowOnRunError: boolean
    onResolve: (result: AgentResult) => void
    onReject: (error: unknown) => void
  }): AsyncGenerator<StreamChunk> {
    const {
      options,
      identity,
      abortLink,
      accumulator,
      middleware,
      shouldThrowOnRunError,
      onResolve,
      onReject,
    } = params

    const traceDeferred = this.#startStreamingTrace(identity)
    let hasSettled = false
    let runErrorFromChunk: unknown

    try {
      const rawStream = chat({
        ...this.#buildTanStackOptions(options, identity, abortLink.abortController),
        stream: true,
        middleware: [middleware],
      })

      for await (const chunk of rawStream) {
        if (chunk.type === 'TEXT_MESSAGE_CONTENT' && !this.#readSubagentRunId(chunk)) {
          accumulator.streamedText += chunk.delta
        }

        this.#observeChunkMetadata(chunk, accumulator)

        /**
         * Capture terminal RUN_ERROR chunks emitted in streaming mode
         */
        if (chunk.type === 'RUN_ERROR') {
          const rawCause = accumulator.capturedError ?? new Error(chunk.message)
          runErrorFromChunk = this.#normalizeError(
            rawCause,
            identity.provider,
            abortLink.abortController.signal
          )

          if (!shouldThrowOnRunError) {
            yield chunk
          }

          continue
        }

        yield chunk
      }

      /**
       * Surface a provider error emitted via RUN_ERROR chunk
       */
      if (runErrorFromChunk !== undefined) {
        hasSettled = true
        await traceDeferred?.reject(runErrorFromChunk)
        onReject(runErrorFromChunk)

        if (shouldThrowOnRunError) {
          throw runErrorFromChunk
        }

        return
      }

      const result = this.#buildResult(accumulator)
      hasSettled = true
      await traceDeferred?.resolve(result)
      onResolve(result)
    } catch (error) {
      const normalizedError = this.#normalizeError(
        error,
        identity.provider,
        abortLink.abortController.signal
      )

      if (!hasSettled) {
        hasSettled = true
        await traceDeferred?.reject(normalizedError)
        onReject(normalizedError)
      }

      throw normalizedError
    } finally {
      abortLink.cleanup()

      /**
       * Abort and settle when the consumer exits iteration early via break/return
       */
      if (!hasSettled) {
        accumulator.wasAborted = true
        abortLink.abortController.abort()
        const abortedResult = this.#buildResult(accumulator)
        await traceDeferred?.resolve(abortedResult)
        onResolve(abortedResult)
      }
    }
  }

  /**
   * Maps raw TanStack StreamChunks into normalized AdonisJS AiStreamEvent objects.
   */
  async *#mapToStreamEvents(
    rawStream: AsyncIterable<StreamChunk>,
    accumulator: RunAccumulator,
    identity: { runId: string; threadId: string | undefined },
    buildFinalResult: () => AgentResult
  ): AsyncGenerator<AiStreamEvent> {
    const toolNamesById = new Map<string, string>()

    for await (const chunk of rawStream) {
      if (chunk.type === 'TOOL_CALL_START') {
        toolNamesById.set(chunk.toolCallId, chunk.toolCallName)
        continue
      }

      const events = this.#normalizeChunk(chunk, toolNamesById, identity)
      for (const event of events) {
        yield event
      }
    }

    /**
     * Emit a final `finished` event when the stream completes without aborting
     */
    if (!accumulator.wasAborted) {
      yield {
        type: 'finished',
        result: buildFinalResult(),
      }
    }
  }

  /**
   * Converts a single TanStack StreamChunk into zero or more AiStreamEvents.
   */
  #normalizeChunk(
    chunk: StreamChunk,
    toolNamesById: Map<string, string>,
    identity: { runId: string; threadId: string | undefined }
  ): AiStreamEvent[] {
    if (chunk.type === 'TEXT_MESSAGE_CONTENT') {
      const subagentRunId = this.#readSubagentRunId(chunk)
      return [
        {
          type: 'text',
          delta: chunk.delta,
          ...(subagentRunId ? { subagentRunId } : {}),
        },
      ]
    }

    if (chunk.type === 'REASONING_MESSAGE_CONTENT') {
      const subagentRunId = this.#readSubagentRunId(chunk)
      return [
        {
          type: 'thinking',
          delta: chunk.delta,
          ...(subagentRunId ? { subagentRunId } : {}),
        },
      ]
    }

    if (chunk.type === 'TOOL_CALL_END') {
      const subagentRunId = this.#readSubagentRunId(chunk)
      const toolName = toolNamesById.get(chunk.toolCallId) ?? ''
      return [
        {
          type: 'tool_call',
          toolCallId: chunk.toolCallId,
          toolName,
          input: chunk.input,
          ...(subagentRunId ? { subagentRunId } : {}),
        },
      ]
    }

    if (chunk.type === 'TOOL_CALL_RESULT') {
      const subagentRunId = this.#readSubagentRunId(chunk)
      const toolName = toolNamesById.get(chunk.toolCallId) ?? ''
      return [
        {
          type: 'tool_result',
          toolCallId: chunk.toolCallId,
          toolName,
          result: chunk.content,
          ...(subagentRunId ? { subagentRunId } : {}),
        },
      ]
    }

    if (chunk.type === 'CUSTOM') {
      const subagentRunId = this.#readSubagentRunId(chunk)
      const isPlainObject =
        typeof chunk.value === 'object' && chunk.value !== null && !Array.isArray(chunk.value)
      const payload = isPlainObject
        ? (chunk.value as Record<string, unknown>)
        : { value: chunk.value }

      return [
        {
          type: 'custom',
          name: chunk.name,
          payload,
          ...(subagentRunId ? { subagentRunId } : {}),
        },
      ]
    }

    if (chunk.type === 'RUN_FINISHED' && chunk.outcome?.type === 'interrupt') {
      return this.#extractInterrupts(chunk, identity.runId, identity.threadId).map((interrupt) => ({
        type: 'interrupt' as const,
        interrupt,
      }))
    }

    return []
  }

  /**
   * Validates caller-provided run options before calling TanStack AI.
   */
  #validateOptions(options: ChatRunOptions): void {
    const hasNoMessages = !Array.isArray(options?.messages) || options.messages.length === 0

    /**
     * Require at least one message to run a chat request
     */
    if (hasNoMessages) {
      throw new InvalidArgumentsException('Invalid chat run options. Missing "messages" array')
    }

    const hasInvalidMaxSteps = options.maxSteps !== undefined && options.maxSteps < 1
    if (hasInvalidMaxSteps) {
      throw new InvalidArgumentsException(
        'Invalid chat run options. "maxSteps" must be greater than or equal to 1'
      )
    }

    const hasInvalidTimeout = options.timeoutMs !== undefined && options.timeoutMs <= 0
    if (hasInvalidTimeout) {
      throw new InvalidArgumentsException(
        'Invalid chat run options. "timeoutMs" must be greater than 0'
      )
    }
  }

  /**
   * Resolves stable run identifiers and provider/model metadata for a call.
   */
  #resolveRunIdentity(options: ChatRunOptions) {
    return {
      runId: options.runId ?? randomUUID(),
      threadId: options.threadId,
      wireThreadId: options.threadId ?? randomUUID(),
      provider: options.provider ?? this.#adapter.name,
      model: options.model ?? this.#adapter.model,
    }
  }

  /**
   * Builds the internal TanStack chat options without leaking them publicly.
   */
  #buildTanStackOptions(
    options: ChatRunOptions,
    identity: { runId: string; wireThreadId: string },
    abortController: AbortController
  ) {
    const messages: ModelMessage[] = options.messages.map((message) => ({
      role: message.role,
      content: message.content,
      ...(message.name !== undefined ? { name: message.name } : {}),
      ...(message.toolCallId !== undefined ? { toolCallId: message.toolCallId } : {}),
    }))

    const modelOptions: Record<string, unknown> = {}
    if (options.temperature !== undefined) {
      modelOptions.temperature = options.temperature
    }
    if (options.maxTokens !== undefined) {
      modelOptions.maxTokens = options.maxTokens
    }

    const hasModelOptions = Object.keys(modelOptions).length > 0

    return {
      adapter: this.#adapter,
      messages,
      threadId: identity.wireThreadId,
      runId: identity.runId,
      abortController,
      debug: false,
      ...(options.systemPrompts ? { systemPrompts: options.systemPrompts } : {}),
      ...(options.maxSteps !== undefined
        ? {
            agentLoopStrategy: combineStrategies([
              maxIterations(options.maxSteps),
              untilFinishReason(['length']),
            ]),
          }
        : {}),
      ...(hasModelOptions ? { modelOptions } : {}),
    }
  }

  /**
   * Links optional caller AbortSignal and timeoutMs into a dedicated AbortController.
   */
  #createAbortLink(options: ChatRunOptions) {
    const abortController = new AbortController()
    const signals: AbortSignal[] = []

    if (options.signal) {
      signals.push(options.signal)
    }

    if (options.timeoutMs !== undefined) {
      signals.push(AbortSignal.timeout(options.timeoutMs))
    }

    if (signals.length === 0) {
      return {
        abortController,
        cleanup: () => {},
      }
    }

    const combinedSignal = signals.length === 1 ? signals[0] : AbortSignal.any(signals)

    if (combinedSignal.aborted) {
      abortController.abort(combinedSignal.reason)
      return {
        abortController,
        cleanup: () => {},
      }
    }

    const onAbort = () => {
      abortController.abort(combinedSignal.reason)
    }

    combinedSignal.addEventListener('abort', onAbort, { once: true })

    return {
      abortController,
      cleanup: () => {
        combinedSignal.removeEventListener('abort', onAbort)
      },
    }
  }

  /**
   * Creates lazy settlement state for a stream's `.result` promise so
   * errors during iteration never trigger unhandled rejections if `.result` is unused.
   */
  #createStreamSettlement() {
    let settlement: StreamSettlement = { status: 'pending' }
    let deferredResult: {
      promise: Promise<AgentResult>
      resolve: (value: AgentResult) => void
      reject: (error: unknown) => void
    } | null = null

    return {
      resolve: (result: AgentResult) => {
        if (settlement.status !== 'pending') {
          return
        }
        settlement = { status: 'resolved', value: result }
        deferredResult?.resolve(result)
      },
      reject: (error: unknown) => {
        if (settlement.status !== 'pending') {
          return
        }
        settlement = { status: 'rejected', error }
        deferredResult?.reject(error)
      },
      getResult: (): Promise<AgentResult> => {
        if (settlement.status === 'resolved') {
          return Promise.resolve(settlement.value)
        }

        if (settlement.status === 'rejected') {
          return Promise.reject(settlement.error)
        }

        if (!deferredResult) {
          let resolvePromise!: (value: AgentResult) => void
          let rejectPromise!: (error: unknown) => void
          const promise = new Promise<AgentResult>((resolve, reject) => {
            resolvePromise = resolve
            rejectPromise = reject
          })
          deferredResult = { promise, resolve: resolvePromise, reject: rejectPromise }
        }

        return deferredResult.promise
      },
    }
  }

  /**
   * Creates the initial mutable accumulator for a single run.
   */
  #createAccumulator(identity: {
    runId: string
    threadId: string | undefined
    provider: string
    model: string
  }): RunAccumulator {
    return {
      runId: identity.runId,
      threadId: identity.threadId,
      provider: identity.provider,
      model: identity.model,
      text: '',
      streamedText: '',
      steps: 0,
      finishReason: null,
      loopStopped: false,
      wasAborted: false,
      interrupts: [],
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      },
    }
  }

  /**
   * Creates the internal TanStack ChatMiddleware that collects run metadata.
   */
  #createCollectorMiddleware(accumulator: RunAccumulator): ChatMiddleware {
    return {
      name: 'adonisjs-ai-result-collector',
      onIteration: () => {
        accumulator.steps += 1
      },
      onUsage: (_ctx, usage) => {
        accumulator.usage.inputTokens += usage.promptTokens
        accumulator.usage.outputTokens += usage.completionTokens
        accumulator.usage.totalTokens += usage.totalTokens

        const cachedTokens = usage.promptTokensDetails?.cachedTokens
        if (cachedTokens !== undefined) {
          accumulator.usage.cachedInputTokens =
            (accumulator.usage.cachedInputTokens ?? 0) + cachedTokens
        }
      },
      onFinish: (_ctx, info) => {
        accumulator.finishReason = info.finishReason
        accumulator.text = info.content
      },
      onAbort: () => {
        accumulator.wasAborted = true
      },
      onError: (_ctx, info) => {
        accumulator.capturedError = info.error
      },
    }
  }

  /**
   * Extracts chunk-level metadata such as loopStopped and HITL interrupt outcomes.
   */
  #observeChunkMetadata(chunk: StreamChunk, accumulator: RunAccumulator): void {
    if (chunk.type !== 'RUN_FINISHED') {
      return
    }

    if (chunk.metadata?.tanstack?.loopStopped === true) {
      accumulator.loopStopped = true
    }

    if (chunk.outcome?.type === 'interrupt') {
      const interrupts = this.#extractInterrupts(chunk, accumulator.runId, accumulator.threadId)
      interrupts.forEach((interrupt) => {
        accumulator.interrupts.push(interrupt)
      })
    }
  }

  /**
   * Builds the final normalized AgentResult from the run accumulator.
   */
  #buildResult(accumulator: RunAccumulator): AgentResult {
    const status = this.#resolveRunStatus(accumulator)

    return {
      status,
      runId: accumulator.runId,
      threadId: accumulator.threadId,
      text: accumulator.text || accumulator.streamedText,
      output: undefined,
      interrupts: accumulator.interrupts,
      usage: accumulator.usage,
      steps: accumulator.steps,
      finishReason: accumulator.finishReason,
      loopStopped: accumulator.loopStopped,
      provider: accumulator.provider,
      model: accumulator.model,
    }
  }

  /**
   * Determines the final RunStatus from the accumulated lifecycle flags.
   */
  #resolveRunStatus(accumulator: RunAccumulator): RunStatus {
    if (accumulator.wasAborted) {
      return 'aborted'
    }

    if (accumulator.interrupts.length > 0) {
      return 'interrupted'
    }

    return 'completed'
  }

  /**
   * Wraps provider failures in E_AI_PROVIDER_ERROR while preserving AbortError unchanged.
   */
  #normalizeError(error: unknown, provider: string, signal: AbortSignal): unknown {
    /**
     * Never wrap abort errors when the run signal has been aborted
     */
    if (signal.aborted) {
      return error
    }

    if (error instanceof E_AI_PROVIDER_ERROR) {
      return error
    }

    return new E_AI_PROVIDER_ERROR([provider], { cause: error })
  }

  /**
   * Publishes a streaming model call on `adonisjs.ai.model_call` when subscribers listen.
   */
  #startStreamingTrace(identity: {
    runId: string
    threadId: string | undefined
    provider: string
    model: string
  }) {
    if (!aiModelCall.hasSubscribers) {
      return null
    }

    let resolveTrace!: (value: AgentResult) => void
    let rejectTrace!: (error: unknown) => void
    const promise = new Promise<AgentResult>((resolve, reject) => {
      resolveTrace = resolve
      rejectTrace = reject
    })

    const tracedPromise = aiModelCall
      .tracePromise(() => promise, {
        operation: 'chat',
        runId: identity.runId,
        threadId: identity.threadId,
        provider: identity.provider,
        model: identity.model,
        streaming: true,
      })
      .catch(() => {
        /**
         * Rejection is already surfaced to the stream consumer and `.result`
         */
      })

    return {
      resolve: async (value: AgentResult) => {
        resolveTrace(value)
        await tracedPromise
      },
      reject: async (error: unknown) => {
        rejectTrace(error)
        await tracedPromise
      },
    }
  }

  /**
   * Extracts normalized InterruptRecord objects from an interrupted RUN_FINISHED chunk.
   */
  #extractInterrupts(
    chunk: Extract<StreamChunk, { type: 'RUN_FINISHED' }>,
    runId: string,
    threadId: string | undefined
  ): InterruptRecord[] {
    const outcome = chunk.outcome as
      | {
          type?: string
          interrupts?: Array<{
            id?: string
            type?: string
            payload?: Record<string, unknown>
          }>
        }
      | undefined

    if (outcome?.type !== 'interrupt' || !Array.isArray(outcome.interrupts)) {
      return []
    }

    const requestedAt = chunk.timestamp ?? Date.now()
    return outcome.interrupts.map((interrupt) => ({
      interruptId: interrupt.id ?? randomUUID(),
      runId,
      threadId,
      type: interrupt.type ?? 'tool_approval',
      payload: interrupt.payload ?? {},
      status: 'pending' as const,
      requestedAt,
    }))
  }

  /**
   * Reads the optional subagentRunId property from a stream chunk.
   */
  #readSubagentRunId(chunk: StreamChunk): string | undefined {
    if ('subagentRunId' in chunk && typeof chunk.subagentRunId === 'string') {
      return chunk.subagentRunId
    }

    return undefined
  }
}
