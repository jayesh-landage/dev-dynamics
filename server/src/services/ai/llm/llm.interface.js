/**
 * Safe error thrown by LLM adapters. Never contains API keys or raw provider stacks.
 */
export class LLMError extends Error {
  /**
   * @param {string} message
   * @param {number} [statusCode=503]
   */
  constructor(message = 'AI service is unavailable', statusCode = 503) {
    super(message);
    this.name = 'LLMError';
    this.statusCode = statusCode;
  }
}

/**
 * @typedef {Object} NormalizedToolDef
 * @property {string} name
 * @property {string} description
 * @property {object} parameters - JSON Schema object
 */

/**
 * @typedef {Object} NormalizedToolCall
 * @property {string} id
 * @property {string} name
 * @property {object} arguments
 */

/**
 * @typedef {Object} StreamChatResult
 * @property {string} text
 * @property {NormalizedToolCall[]} toolCalls
 * @property {{ inputTokens: number, outputTokens: number }} usage
 * @property {string} stopReason
 */

/**
 * Abstract LLM provider contract.
 */
export class LLMProvider {
  /**
   * Streams a chat completion with optional tool definitions.
   * @param {{
   *   system: string,
   *   messages: Array<object>,
   *   tools?: NormalizedToolDef[],
   *   signal?: AbortSignal,
   *   onToken?: (text: string) => void,
   *   onToolCall?: (toolCall: NormalizedToolCall) => void
   * }} _params
   * @returns {Promise<StreamChatResult>}
   */
  async streamChat(_params) {
    throw new Error('streamChat() not implemented');
  }
}
