/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

/**
 * Terminal or paused status of a chat or agent run
 */
export type RunStatus = 'completed' | 'interrupted' | 'aborted'

/**
 * Aggregated token usage across all model calls in a run
 */
export interface TokenUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
  cachedInputTokens?: number
}

/**
 * Read-only record of a pending or resolved human-in-the-loop interrupt
 */
export interface InterruptRecord {
  interruptId: string
  runId: string
  threadId?: string
  type: string
  payload: Record<string, unknown>
  status: 'pending' | 'resolved' | 'cancelled'
  requestedAt: number
  resolvedAt?: number
  response?: unknown
}

/**
 * Normalized result returned by a chat or agent run
 */
export interface AgentResult<Output = unknown> {
  status: RunStatus
  runId: string
  threadId: string | undefined
  text: string
  output: Output
  interrupts: InterruptRecord[]
  usage: TokenUsage
  steps: number
  finishReason: string | null
  loopStopped: boolean
  provider: string
  model: string
}

/**
 * Normalized event yielded by an AiStream
 */
export type AiStreamEvent<Output = unknown> =
  | { type: 'text'; delta: string; subagentRunId?: string }
  | { type: 'thinking'; delta: string; subagentRunId?: string }
  | {
      type: 'tool_call'
      toolCallId: string
      toolName: string
      input: unknown
      subagentRunId?: string
    }
  | {
      type: 'tool_result'
      toolCallId: string
      toolName: string
      result: unknown
      subagentRunId?: string
    }
  | { type: 'interrupt'; interrupt: InterruptRecord }
  | {
      type: 'custom'
      name: string
      payload: Record<string, unknown>
      subagentRunId?: string
    }
  | { type: 'finished'; result: AgentResult<Output> }

/**
 * Options used to construct an AiStream
 */
export interface AiStreamOptions<Output = unknown> {
  /**
   * Produces the normalized stream of AdonisJS AI events
   */
  createEventStream: () => AsyncIterable<AiStreamEvent<Output>>

  /**
   * Returns a standard Web Response streaming Server-Sent Events
   */
  createSseResponse: (init?: ResponseInit) => Response

  /**
   * Returns the promise that settles with the final AgentResult
   */
  getResult: () => Promise<AgentResult<Output>>

  /**
   * Aborts the underlying run
   */
  abort: (reason?: unknown) => void
}

/**
 * Message passed into a chat run
 */
export interface ChatMessage {
  role: 'user' | 'assistant' | 'tool'
  content: string | null
  name?: string
  toolCallId?: string
}

/**
 * Options accepted by a low-level chat run
 */
export interface ChatRunOptions {
  messages: ChatMessage[]
  systemPrompts?: string[]
  provider?: string
  model?: string
  runId?: string
  threadId?: string
  maxSteps?: number
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
  timeoutMs?: number
}

/**
 * Tracing payload published on the `adonisjs.ai.agent_run` channel
 */
export interface AiAgentRunTracingData {
  agentName?: string
  runId: string
  threadId?: string
  provider: string
  model: string
  streaming: boolean
}

/**
 * Tracing payload published on the `adonisjs.ai.model_call` channel
 */
export interface AiModelCallTracingData {
  operation: 'chat' | 'embed' | 'rerank' | 'image' | 'audio' | 'transcribe'
  runId?: string
  threadId?: string
  provider: string
  model: string
  streaming?: boolean
}

/**
 * Tracing payload published on the `adonisjs.ai.tool_execute` channel
 */
export interface AiToolExecuteTracingData {
  toolName: string
  toolCallId: string
  runId?: string
  threadId?: string
}
