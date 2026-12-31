/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { test } from '@japa/runner'
import { fakeText } from '@tanstack/ai/testing'
import { AiStream, errors, tracingChannels } from '../index.ts'
import * as subpathTracingChannels from '../src/tracing_channels.ts'
import { ChatRunner } from '../src/runtime/chat_runner.ts'
import type { AiModelCallTracingData, AiStreamEvent } from '../src/types.ts'

test.group('ChatRunner | run', () => {
  test('execute a non-streaming chat call and return a normalized AgentResult', async ({
    assert,
  }) => {
    const adapter = fakeText({ model: 'test-model' })
    adapter.setResponses([{ text: 'Hello from AdonisJS AI' }])
    const runner = new ChatRunner(adapter)

    const result = await runner.run({
      messages: [{ role: 'user', content: 'Say hello' }],
      runId: 'run-1',
    })

    assert.equal(result.status, 'completed')
    assert.equal(result.runId, 'run-1')
    assert.isUndefined(result.threadId)
    assert.equal(result.text, 'Hello from AdonisJS AI')
    assert.isUndefined(result.output)
    assert.deepEqual(result.interrupts, [])
    assert.isAbove(result.usage.inputTokens, 0)
    assert.isAbove(result.usage.outputTokens, 0)
    assert.equal(result.usage.totalTokens, result.usage.inputTokens + result.usage.outputTokens)
    assert.equal(result.steps, 1)
    assert.equal(result.finishReason, 'stop')
    assert.isFalse(result.loopStopped)
    assert.equal(result.provider, 'fake')
    assert.equal(result.model, 'test-model')
  })

  test('preserve threadId and cached token counts when provided', async ({ assert }) => {
    const adapter = fakeText({ model: 'cached-model', cache: true })
    adapter.setResponses([{ text: 'First reply' }, { text: 'Second reply' }])
    const runner = new ChatRunner(adapter)

    await runner.run({
      messages: [{ role: 'user', content: 'Hello cached world' }],
      threadId: 'thread-42',
    })

    const second = await runner.run({
      messages: [{ role: 'user', content: 'Hello cached world again' }],
      threadId: 'thread-42',
      provider: 'anthropic',
    })

    assert.equal(second.threadId, 'thread-42')
    assert.equal(second.provider, 'anthropic')
    assert.equal(second.model, 'cached-model')
    assert.isNumber(second.usage.cachedInputTokens)
  })

  test('wrap provider errors in E_AI_PROVIDER_ERROR with original cause', async ({ assert }) => {
    assert.plan(3)

    const adapter = fakeText({ model: 'test-model' })
    adapter.setResponses([{ error: 'Upstream rate limit exceeded' }])
    const runner = new ChatRunner(adapter)

    try {
      await runner.run({
        messages: [{ role: 'user', content: 'Trigger error' }],
        provider: 'openai',
      })
    } catch (error) {
      assert.instanceOf(error, errors.E_AI_PROVIDER_ERROR)
      assert.equal(
        (error as Error).message,
        'Unable to complete AI request using the "openai" provider'
      )
      assert.equal(((error as Error).cause as Error).message, 'Upstream rate limit exceeded')
    }
  })

  test('reject without wrapping when signal is already aborted', async ({ assert }) => {
    assert.plan(2)

    const adapter = fakeText({ model: 'test-model' })
    adapter.setResponses([{ text: 'Should not run' }])
    const runner = new ChatRunner(adapter)

    try {
      await runner.run({
        messages: [{ role: 'user', content: 'Cancelled before start' }],
        signal: AbortSignal.abort(),
      })
    } catch (error) {
      assert.notInstanceOf(error, errors.E_AI_PROVIDER_ERROR)
      assert.equal((error as Error).message, 'This operation was aborted')
    }
  })

  test('pass through AbortError unchanged when adapter aborts mid-call', async ({ assert }) => {
    assert.plan(2)

    const abortController = new AbortController()
    const adapter = fakeText({ model: 'test-model' })
    adapter.setResponses([
      () => {
        abortController.abort()
        throw abortController.signal.reason
      },
    ])
    const runner = new ChatRunner(adapter)

    try {
      await runner.run({
        messages: [{ role: 'user', content: 'Abort mid-flight' }],
        signal: abortController.signal,
      })
    } catch (error) {
      assert.notInstanceOf(error, errors.E_AI_PROVIDER_ERROR)
      assert.equal((error as Error).message, 'This operation was aborted')
    }
  })

  test('reject invalid options with InvalidArgumentsException', async ({ assert }) => {
    const adapter = fakeText({ model: 'test-model' })
    const runner = new ChatRunner(adapter)

    assert.throws(
      () => runner.run({ messages: [] }),
      'Invalid chat run options. Missing "messages" array'
    )
    assert.throws(
      () => runner.run({ messages: [{ role: 'user', content: 'Hi' }], maxSteps: 0 }),
      'Invalid chat run options. "maxSteps" must be greater than or equal to 1'
    )
    assert.throws(
      () => runner.run({ messages: [{ role: 'user', content: 'Hi' }], timeoutMs: 0 }),
      'Invalid chat run options. "timeoutMs" must be greater than 0'
    )
  })
})

test.group('ChatRunner | stream', () => {
  test('stream normalized AiStreamEvents and resolve .result to AgentResult', async ({
    assert,
  }) => {
    const adapter = fakeText({ model: 'stream-model' })
    adapter.setResponses([{ thinking: 'Let me think', text: 'Streaming hello world' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Stream something' }],
      runId: 'run-stream-1',
      threadId: 'thread-stream-1',
    })

    assert.instanceOf(stream, AiStream)

    const events: AiStreamEvent[] = []
    for await (const event of stream) {
      events.push(event)
    }

    const thinkingText = events
      .filter((event) => event.type === 'thinking')
      .map((event) => event.delta)
      .join('')
    const visibleText = events
      .filter((event) => event.type === 'text')
      .map((event) => event.delta)
      .join('')
    const finishedEvent = events.find((event) => event.type === 'finished')
    const result = await stream.result

    assert.equal(thinkingText, 'Let me think')
    assert.equal(visibleText, 'Streaming hello world')
    assert.isDefined(finishedEvent)
    assert.deepEqual(finishedEvent?.result, result)
    assert.equal(result.status, 'completed')
    assert.equal(result.runId, 'run-stream-1')
    assert.equal(result.threadId, 'thread-stream-1')
    assert.equal(result.text, 'Streaming hello world')
    assert.equal(result.steps, 1)
    assert.equal(result.finishReason, 'stop')
    assert.isFalse(result.loopStopped)
    assert.equal(result.provider, 'fake')
    assert.equal(result.model, 'stream-model')
  })

  test('drain the stream when awaiting .result without iterating', async ({ assert }) => {
    const adapter = fakeText({ model: 'stream-model' })
    adapter.setResponses([{ text: 'Drained automatically' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Drain me' }],
    })

    const result = await stream.result

    assert.equal(result.status, 'completed')
    assert.equal(result.text, 'Drained automatically')
    assert.equal(result.steps, 1)
  })

  test('allow reading .result before iterating the stream', async ({ assert }) => {
    const adapter = fakeText({ model: 'stream-model' })
    adapter.setResponses([{ text: 'Ordered read' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Read result first' }],
    })

    const resultPromise = stream.result
    let collected = ''
    for await (const event of stream) {
      if (event.type === 'text') {
        collected += event.delta
      }
    }

    const result = await resultPromise

    assert.equal(collected, 'Ordered read')
    assert.equal(result.text, 'Ordered read')
  })

  test('return a Web SSE Response from .toSseResponse() and settle .result', async ({ assert }) => {
    const adapter = fakeText({ model: 'sse-model' })
    adapter.setResponses([{ text: 'Hello SSE world' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Stream SSE' }],
      runId: 'run-sse-1',
    })

    const response = stream.toSseResponse({ headers: { 'X-Adonis-Ai': '1' } })

    assert.instanceOf(response, Response)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'text/event-stream')
    assert.equal(response.headers.get('x-adonis-ai'), '1')

    const body = await response.text()
    const result = await stream.result

    assert.include(body, 'data: ')
    assert.include(body, '"type":"TEXT_MESSAGE_CONTENT"')
    assert.include(body, '"type":"RUN_FINISHED"')
    assert.equal(result.status, 'completed')
    assert.equal(result.text, 'Hello SSE world')
    assert.equal(result.runId, 'run-sse-1')
  })

  test('cancel cleanly when .abort() is called during streaming', async ({ assert }) => {
    const adapter = fakeText({ model: 'abort-model' })
    adapter.setResponses([{ text: 'A long streaming response that will be aborted early' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Stream and abort' }],
    })

    const received: AiStreamEvent[] = []
    for await (const event of stream) {
      received.push(event)
      if (event.type === 'text') {
        stream.abort()
      }
    }

    const result = await stream.result

    assert.isAtLeast(received.length, 1)
    assert.equal(result.status, 'aborted')
  })

  test('reject iteration and .result with E_AI_PROVIDER_ERROR on stream failure', async ({
    assert,
  }) => {
    assert.plan(4)

    const adapter = fakeText({ model: 'error-model' })
    adapter.setResponses([{ error: 'Provider 503 unavailable' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Fail stream' }],
      provider: 'gemini',
    })

    const resultPromise = stream.result

    try {
      const collected: AiStreamEvent[] = []
      for await (const event of stream) {
        collected.push(event)
      }
    } catch (error) {
      assert.instanceOf(error, errors.E_AI_PROVIDER_ERROR)
      assert.equal(
        (error as Error).message,
        'Unable to complete AI request using the "gemini" provider'
      )
      assert.equal(((error as Error).cause as Error).message, 'Provider 503 unavailable')
    }

    await assert.rejects(
      () => resultPromise,
      'Unable to complete AI request using the "gemini" provider'
    )
  })

  test('throw RuntimeException when consuming an AiStream more than once', async ({ assert }) => {
    const adapter = fakeText({ model: 'stream-model' })
    adapter.setResponses([{ text: 'Once only' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Consume twice' }],
    })

    const response = stream.toSseResponse()

    assert.throws(() => stream.toSseResponse(), 'Cannot consume AiStream more than once')
    await response.text()
  })
})

test.group('Tracing channels', () => {
  test('export the three diagnostics_channel tracing channels by name', ({ assert }) => {
    assert.equal(
      subpathTracingChannels.aiAgentRun.start.name,
      'tracing:adonisjs.ai.agent_run:start'
    )
    assert.equal(
      subpathTracingChannels.aiModelCall.start.name,
      'tracing:adonisjs.ai.model_call:start'
    )
    assert.equal(
      subpathTracingChannels.aiToolExecute.start.name,
      'tracing:adonisjs.ai.tool_execute:start'
    )
    assert.strictEqual(tracingChannels.aiAgentRun, subpathTracingChannels.aiAgentRun)
    assert.strictEqual(tracingChannels.aiModelCall, subpathTracingChannels.aiModelCall)
    assert.strictEqual(tracingChannels.aiToolExecute, subpathTracingChannels.aiToolExecute)
  })

  test('publish adonisjs.ai.model_call trace events for non-streaming runs', async ({
    assert,
    cleanup,
  }) => {
    const events: string[] = []
    let capturedData: AiModelCallTracingData | undefined

    const subscribers = {
      start(message: AiModelCallTracingData) {
        events.push('start')
        capturedData = message
      },
      asyncEnd() {
        events.push('asyncEnd')
      },
    }

    tracingChannels.aiModelCall.subscribe(subscribers)
    cleanup(() => tracingChannels.aiModelCall.unsubscribe(subscribers))

    const adapter = fakeText({ model: 'traced-model' })
    adapter.setResponses([{ text: 'Traced reply' }])
    const runner = new ChatRunner(adapter)

    await runner.run({
      messages: [{ role: 'user', content: 'Trace me' }],
      runId: 'run-trace-1',
      threadId: 'thread-trace-1',
    })

    assert.deepEqual(events, ['start', 'asyncEnd'])
    assert.equal(capturedData?.operation, 'chat')
    assert.equal(capturedData?.provider, 'fake')
    assert.equal(capturedData?.model, 'traced-model')
    assert.equal(capturedData?.runId, 'run-trace-1')
    assert.equal(capturedData?.threadId, 'thread-trace-1')
    assert.isFalse(capturedData?.streaming)
  })

  test('publish adonisjs.ai.model_call trace events for streaming runs', async ({
    assert,
    cleanup,
  }) => {
    const events: string[] = []
    let capturedData: AiModelCallTracingData | undefined

    const subscribers = {
      start(message: AiModelCallTracingData) {
        events.push('start')
        capturedData = message
      },
      asyncEnd() {
        events.push('asyncEnd')
      },
    }

    tracingChannels.aiModelCall.subscribe(subscribers)
    cleanup(() => tracingChannels.aiModelCall.unsubscribe(subscribers))

    const adapter = fakeText({ model: 'traced-stream-model' })
    adapter.setResponses([{ text: 'Traced stream reply' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Trace stream' }],
      runId: 'run-trace-2',
    })

    await stream.result

    assert.deepEqual(events, ['start', 'asyncEnd'])
    assert.equal(capturedData?.operation, 'chat')
    assert.equal(capturedData?.provider, 'fake')
    assert.equal(capturedData?.model, 'traced-stream-model')
    assert.equal(capturedData?.runId, 'run-trace-2')
    assert.isTrue(capturedData?.streaming)
  })
})
