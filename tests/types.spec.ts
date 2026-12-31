/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { test } from '@japa/runner'
import type { TracingChannel } from 'node:diagnostics_channel'
import type {
  ModelMessage as TanStackModelMessage,
  RunStatus as TanStackRunStatus,
  StreamChunk as TanStackStreamChunk,
  TokenUsage as TanStackTokenUsage,
} from '@tanstack/ai'
import { errors, tracingChannels, type AiStream } from '../index.ts'
import type {
  AgentResult,
  AiAgentRunTracingData,
  AiModelCallTracingData,
  AiToolExecuteTracingData,
  ChatRunOptions,
  ModelMessage,
  RunStatus,
  StreamChunk,
  TokenUsage,
} from '../src/types.ts'
import type { ChatRunner } from '../src/runtime/chat_runner.ts'

test.group('Public types', () => {
  test('re-export TanStack plain data types from src/types.ts', ({ expectTypeOf }) => {
    expectTypeOf<StreamChunk>().toEqualTypeOf<TanStackStreamChunk>()
    expectTypeOf<ModelMessage>().toEqualTypeOf<TanStackModelMessage>()
    expectTypeOf<TokenUsage>().toEqualTypeOf<TanStackTokenUsage>()
    expectTypeOf<RunStatus>().toEqualTypeOf<TanStackRunStatus>()
  })

  test('expose AgentResult with re-exported RunStatus and TokenUsage', ({ expectTypeOf }) => {
    expectTypeOf<AgentResult<{ summary: string }>>().toEqualTypeOf<{
      status: RunStatus
      runId: string
      threadId: string | undefined
      text: string
      output: { summary: string }
      usage: TokenUsage
      steps: number
      finishReason: string | null
      provider: string
      model: string
    }>()
  })

  test('expose AiStream as AsyncIterable<StreamChunk> with typed result(), SSE response, and abort', ({
    expectTypeOf,
  }) => {
    type SummaryStream = AiStream<{ summary: string }>

    expectTypeOf<SummaryStream>().toExtend<AsyncIterable<StreamChunk>>()
    expectTypeOf<SummaryStream['result']>().parameters.toEqualTypeOf<[]>()
    expectTypeOf<SummaryStream['result']>().returns.toEqualTypeOf<
      Promise<AgentResult<{ summary: string }>>
    >()
    expectTypeOf<SummaryStream['toSseResponse']>().parameters.toEqualTypeOf<[init?: ResponseInit]>()
    expectTypeOf<SummaryStream['toSseResponse']>().returns.toEqualTypeOf<Response>()
    expectTypeOf<SummaryStream['abort']>().parameters.toEqualTypeOf<[reason?: unknown]>()
    expectTypeOf<SummaryStream['abort']>().returns.toEqualTypeOf<void>()
  })

  test('expose ChatRunOptions with modelOptions instead of temperature and maxTokens', ({
    expectTypeOf,
  }) => {
    expectTypeOf<ChatRunOptions['modelOptions']>().toEqualTypeOf<
      Record<string, unknown> | undefined
    >()
    expectTypeOf<ChatRunOptions>().not.toHaveProperty('temperature')
    expectTypeOf<ChatRunOptions>().not.toHaveProperty('maxTokens')
  })

  test('expose ChatRunner run and stream methods with ChatRunOptions and AgentResult', ({
    expectTypeOf,
  }) => {
    expectTypeOf<ChatRunner['run']>().parameters.toEqualTypeOf<[options: ChatRunOptions]>()
    expectTypeOf<ChatRunner['run']>().returns.toEqualTypeOf<Promise<AgentResult>>()
    expectTypeOf<ChatRunner['stream']>().parameters.toEqualTypeOf<[options: ChatRunOptions]>()
    expectTypeOf<ChatRunner['stream']>().returns.toEqualTypeOf<AiStream>()
  })

  test('expose typed tracing channels and branded provider error from root index', ({
    expectTypeOf,
  }) => {
    expectTypeOf(tracingChannels.aiAgentRun).toEqualTypeOf<TracingChannel<AiAgentRunTracingData>>()
    expectTypeOf(tracingChannels.aiModelCall).toEqualTypeOf<
      TracingChannel<AiModelCallTracingData>
    >()
    expectTypeOf(tracingChannels.aiToolExecute).toEqualTypeOf<
      TracingChannel<AiToolExecuteTracingData>
    >()
    expectTypeOf(errors.E_AI_PROVIDER_ERROR).constructorParameters.toEqualTypeOf<
      [args: [provider: string], options?: ErrorOptions]
    >()
  })
})
