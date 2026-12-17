import { setTimeout as delay } from 'node:timers/promises';
import { env } from '../../../config/env.js';
import { EmbedderError, EmbeddingProvider } from './embedder.interface.js';

const OPENAI_EMBED_DIMS = {
  'text-embedding-3-small': 1536,
  'text-embedding-3-large': 3072,
  'text-embedding-ada-002': 1536,
};

const MAX_RETRIES = 3;

/**
 * OpenAI embeddings provider using native fetch (no SDK required).
 */
export class OpenAIEmbedder extends EmbeddingProvider {
  constructor() {
    super();
    this._model = env.OPENAI_EMBED_MODEL || 'text-embedding-3-small';
    this._dimensions = OPENAI_EMBED_DIMS[this._model] || 1536;
  }

  get dimensions() {
    return this._dimensions;
  }

  get modelName() {
    return `openai:${this._model}`;
  }

  /**
   * @param {string[]} texts
   * @param {{ type?: 'document' | 'query' }} [options]
   * @returns {Promise<number[][]>}
   */
  async embedBatch(texts, _options = {}) {
    if (!Array.isArray(texts) || texts.length === 0) return [];

    if (!env.OPENAI_API_KEY) {
      throw new EmbedderError('AI index unavailable: OpenAI API key is not configured', 503, false);
    }

    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetch('https://api.openai.com/v1/embeddings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model: this._model,
            input: texts,
          }),
          signal: AbortSignal.timeout(20000),
        });

        if (res.status === 429 || res.status >= 500) {
          lastErr = new EmbedderError(`Embedding provider error (HTTP ${res.status})`, 503, true);
          if (attempt < MAX_RETRIES) {
            await delay(500 * 2 ** attempt);
            continue;
          }
          throw lastErr;
        }

        if (!res.ok) {
          const code = res.status === 401 || res.status === 403 ? 503 : 502;
          throw new EmbedderError(`Embedding request rejected (HTTP ${res.status})`, code, false);
        }

        const data = await res.json();
        if (!Array.isArray(data?.data) || data.data.length !== texts.length) {
          throw new EmbedderError('Invalid response from embedding provider', 502, false);
        }

        const sorted = [...data.data].sort((a, b) => a.index - b.index);
        return sorted.map((item) => item.embedding);
      } catch (err) {
        if (err instanceof EmbedderError && !err.retryable) {
          throw err;
        }
        lastErr =
          err instanceof EmbedderError
            ? err
            : new EmbedderError('AI index unavailable: embedding service unreachable', 503, true);
        if (attempt < MAX_RETRIES) {
          await delay(500 * 2 ** attempt);
          continue;
        }
      }
    }

    throw lastErr || new EmbedderError('AI index unavailable', 503, false);
  }
}

