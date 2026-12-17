/**
 * Error thrown when an embedding provider is unreachable, misconfigured, or unavailable.
 */
export class EmbedderError extends Error {
  /**
   * @param {string} message
   * @param {number} [statusCode=503]
   * @param {boolean} [retryable=false]
   */
  constructor(message, statusCode = 503, retryable = false) {
    super(message);
    this.name = 'EmbedderError';
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

/**
 * Abstract embedding provider contract.
 * Implementations convert batches of text strings into dense float vectors.
 */
export class EmbeddingProvider {
  /** @returns {number} */
  get dimensions() {
    throw new Error('dimensions getter not implemented');
  }

  /** @returns {string} */
  get modelName() {
    throw new Error('modelName getter not implemented');
  }

  /**
   * Embeds a batch of strings into vector arrays.
   * @param {string[]} _texts
   * @param {{ type?: 'document' | 'query' }} [_options]
   * @returns {Promise<number[][]>}
   */
  async embedBatch(_texts, _options = {}) {
    throw new Error('embedBatch() not implemented');
  }
}

