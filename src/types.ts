/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import type { ModelMessage, RunStatus, StreamChunk, TokenUsage } from '@tanstack/ai'

export type { ModelMessage, RunStatus, StreamChunk, TokenUsage }

/**
 * Result returned by a chat or agent run
 */
export interface AgentResult<Output = unknown> {
  status: RunStatus
  runId: string
  threadId: string | undefined
  text: string
  output: Output
  usage: TokenUsage
  steps: number
  finishReason: string | null
  loopStopped: boolean
  provider: string
  model: string
}

/**
 * Options accepted by a low-level chat run
 */
export interface ChatRunOptions {
  messages: ModelMessage[]
  systemPrompts?: string[]
  provider?: string
  model?: string
  runId?: string
  threadId?: string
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
