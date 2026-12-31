/*
 * @adonisjs/ai
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { createError } from '@poppinss/exception'

/**
 * Raised when an AI provider or adapter fails to complete a request
 */
export const E_AI_PROVIDER_ERROR = createError<[provider: string]>(
  'Unable to complete AI request using the "%s" provider',
  'E_AI_PROVIDER_ERROR'
)
