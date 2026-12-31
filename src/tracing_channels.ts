/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import diagnostics_channel from 'node:diagnostics_channel'
import type {
  AiAgentRunTracingData,
  AiModelCallTracingData,
  AiToolExecuteTracingData,
} from './types.ts'

/**
 * Tracing channel published around an agent run (`prompt`, `stream`, or `resume`)
 */
export const aiAgentRun =
  diagnostics_channel.tracingChannel<AiAgentRunTracingData>('adonisjs.ai.agent_run')

/**
 * Tracing channel published around a model call (chat or standalone modality)
 */
export const aiModelCall =
  diagnostics_channel.tracingChannel<AiModelCallTracingData>('adonisjs.ai.model_call')

/**
 * Tracing channel published around a tool execution
 */
export const aiToolExecute = diagnostics_channel.tracingChannel<AiToolExecuteTracingData>(
  'adonisjs.ai.tool_execute'
)
