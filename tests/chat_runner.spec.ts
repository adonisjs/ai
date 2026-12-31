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
import type { AiModelCallTracingData, StreamChunk } from '../src/types.ts'

test.group('ChatRunner | run', () => {
  test('execute a non-streaming chat call and return AgentResult', async ({ assert }) => {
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
    assert.isAbove(result.usage.promptTokens, 0)
    assert.isAbove(result.usage.completionTokens, 0)
    assert.equal(
      result.usage.totalTokens,
      result.usage.promptTokens + result.usage.completionTokens
    )
    assert.equal(result.steps, 1)
    assert.equal(result.finishReason, 'stop')
    assert.equal(result.provider, 'fake')
    assert.equal(result.model, 'test-model')
  })

  test('preserve threadId and cached token details when provided', async ({ assert }) => {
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
    assert.isNumber(second.usage.promptTokensDetails?.cachedTokens)
  })

  test('forward modelOptions unchanged to the adapter', async ({ assert }) => {
    let receivedModelOptions: Record<string, unknown> | undefined
    const adapter = fakeText({ model: 'options-model' })
    adapter.setResponses([
      ({ request }) => {
        receivedModelOptions = request.modelOptions
        return { text: 'Configured reply' }
      },
    ])
    const runner = new ChatRunner(adapter)
    const modelOptions = { temperature: 0.2, max_tokens: 128, top_p: 0.9 }

    const result = await runner.run({
      messages: [{ role: 'user', content: 'Use custom options' }],
      modelOptions,
    })

    assert.equal(result.text, 'Configured reply')
    assert.strictEqual(receivedModelOptions, modelOptions)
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
    assert.plan(3)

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
      assert.equal(adapter.state.callCount, 0)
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

  test('abort slow runs when timeoutMs expires', async ({ assert }) => {
    const adapter = fakeText({ model: 'slow-model' })
    adapter.setResponses([
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 150))
        return { text: 'Too late' }
      },
    ])
    const runner = new ChatRunner(adapter)

    const result = await runner.run({
      messages: [{ role: 'user', content: 'Take your time' }],
      timeoutMs: 25,
    })

    assert.equal(result.status, 'aborted')
  })

  test('reject invalid options with InvalidArgumentsException', async ({ assert }) => {
    const adapter = fakeText({ model: 'test-model' })
    const runner = new ChatRunner(adapter)

    assert.throws(
      () => runner.run({ messages: [] }),
      'Invalid chat run options. Missing "messages" array'
    )
    assert.throws(
      () => runner.run({ messages: [{ role: 'user', content: 'Hi' }], timeoutMs: 0 }),
      'Invalid chat run options. "timeoutMs" must be greater than 0'
    )
  })
})

test.group('ChatRunner | stream', () => {
  test('stream raw TanStack StreamChunks and resolve .result() to AgentResult', async ({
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

    const chunks: StreamChunk[] = []
    for await (const chunk of stream) {
      chunks.push(chunk)
    }

    const thinkingText = chunks
      .filter((chunk) => chunk.type === 'REASONING_MESSAGE_CONTENT')
      .map((chunk) => chunk.delta)
      .join('')
    const visibleText = chunks
      .filter((chunk) => chunk.type === 'TEXT_MESSAGE_CONTENT')
      .map((chunk) => chunk.delta)
      .join('')
    const result = await stream.result()

    assert.equal(thinkingText, 'Let me think')
    assert.equal(visibleText, 'Streaming hello world')
    assert.isTrue(chunks.some((chunk) => chunk.type === 'RUN_FINISHED'))
    assert.equal(result.status, 'completed')
    assert.equal(result.runId, 'run-stream-1')
    assert.equal(result.threadId, 'thread-stream-1')
    assert.equal(result.text, 'Streaming hello world')
    assert.equal(result.steps, 1)
    assert.equal(result.finishReason, 'stop')
    assert.equal(result.provider, 'fake')
    assert.equal(result.model, 'stream-model')
  })

  test('drain the stream when awaiting .result() without iterating', async ({ assert }) => {
    const adapter = fakeText({ model: 'stream-model' })
    adapter.setResponses([{ text: 'Drained automatically' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Drain me' }],
    })

    const result = await stream.result()

    assert.equal(result.status, 'completed')
    assert.equal(result.text, 'Drained automatically')
    assert.equal(result.steps, 1)
  })

  test('return a Web SSE Response from .toSseResponse() and settle .result()', async ({
    assert,
  }) => {
    const adapter = fakeText({ model: 'sse-model' })
    adapter.setResponses([{ text: 'Hello SSE world' }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Stream SSE' }],
      runId: 'run-sse-1',
    })

    const response = stream.toSseResponse({ headers: { 'X-Adonis-Ai': '1' } })
    const resultPromise = stream.result()

    assert.instanceOf(response, Response)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'text/event-stream')
    assert.equal(response.headers.get('x-adonis-ai'), '1')

    const body = await response.text()
    const result = await resultPromise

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

    const received: StreamChunk[] = []
    for await (const chunk of stream) {
      received.push(chunk)
      if (chunk.type === 'TEXT_MESSAGE_CONTENT') {
        stream.abort()
      }
    }

    const result = await stream.result()

    assert.isAtLeast(received.length, 1)
    assert.equal(result.status, 'aborted')
  })

  test('keep text received before abort when aborting mid-stream', async ({ assert }) => {
    const fullText = 'Hello world from AdonisJS AI streaming runner'
    const adapter = fakeText({ model: 'abort-model' })
    adapter.setResponses([{ text: fullText }])
    const runner = new ChatRunner(adapter)

    const stream = runner.stream({
      messages: [{ role: 'user', content: 'Stream and abort mid-way' }],
    })

    let streamedText = ''
    let textChunkCount = 0
    for await (const chunk of stream) {
      if (chunk.type === 'TEXT_MESSAGE_CONTENT') {
        streamedText += chunk.delta
        textChunkCount += 1
        if (textChunkCount === 3) {
          stream.abort()
        }
      }
    }

    const result = await stream.result()

    assert.equal(result.status, 'aborted')
    assert.equal(result.text, streamedText)
    assert.equal(result.text, 'Hello world ')
    assert.isBelow(result.text.length, fullText.length)
  })

  test('yield RUN_ERROR chunk and reject .result() with E_AI_PROVIDER_ERROR on stream failure', async ({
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

    const chunks: StreamChunk[] = []
    for await (const chunk of stream) {
      chunks.push(chunk)
    }

    assert.isTrue(chunks.some((chunk) => chunk.type === 'RUN_ERROR'))

    try {
      await stream.result()
    } catch (error) {
      assert.instanceOf(error, errors.E_AI_PROVIDER_ERROR)
      assert.equal(
        (error as Error).message,
        'Unable to complete AI request using the "gemini" provider'
      )
      assert.equal(((error as Error).cause as Error).message, 'Provider 503 unavailable')
    }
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

    await stream.result()

    assert.deepEqual(events, ['start', 'asyncEnd'])
    assert.equal(capturedData?.operation, 'chat')
    assert.equal(capturedData?.provider, 'fake')
    assert.equal(capturedData?.model, 'traced-stream-model')
    assert.equal(capturedData?.runId, 'run-trace-2')
    assert.isTrue(capturedData?.streaming)
  })
})
