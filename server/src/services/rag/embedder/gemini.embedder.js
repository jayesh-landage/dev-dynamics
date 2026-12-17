import { setTimeout as delay } from 'node:timers/promises';
import { env } from '../../../config/env.js';
import { EmbedderError, EmbeddingProvider } from './embedder.interface.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_BATCH_SIZE = 100;
const MAX_RETRIES = 3;

/**
 * Maps Gemini embedding HTTP error statuses to safe EmbedderErrors.
 * Never exposes API keys, URLs, or raw provider error bodies.
 * @param {number} status
 * @returns {EmbedderError}
 */
function mapGeminiEmbedError(status) {
  if (status === 400) {
    return new EmbedderError('Embedding request was invalid', 400, false);
  }
  if (status === 401 || status === 403) {
    return new EmbedderError('Embedding provider authentication failed', 503, false);
  }
  if (status === 429) {
    return new EmbedderError('Embedding provider rate limit reached', 429, true);
  }
  if (status >= 500) {
    return new EmbedderError('Embedding provider is temporarily unavailable', 503, true);
  }
  return new EmbedderError('Embedding request rejected by provider', 502, false);
}

/**
 * Google Gemini batch embeddings provider using native fetch (no SDK required).
 */
export class GeminiEmbedder extends EmbeddingProvider {
  constructor() {
    super();
    this._model = (env.GEMINI_EMBED_MODEL || 'gemini-embedding-001').replace(/^models\//, '');
    this._dimensions = env.GEMINI_EMBED_DIMENSIONS || 768;
  }

  get dimensions() {
    return this._dimensions;
  }

  get modelName() {
    return `gemini:${this._model}`;
  }

  /**
   * Embeds a batch of strings (up to 100 per API request) using Gemini batchEmbedContents.
   * @param {string[]} texts
   * @param {{ type?: 'document' | 'query' }} [options]
   * @returns {Promise<number[][]>}
   */
  async embedBatch(texts, options = {}) {
    if (!Array.isArray(texts) || texts.length === 0) return [];

    if (!env.GEMINI_API_KEY) {
      throw new EmbedderError('AI index unavailable: Gemini API key is not configured', 503, false);
    }

    const taskType = options.type === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT';
    const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(this._model)}:batchEmbedContents`;

    const allVectors = [];
    for (let offset = 0; offset < texts.length; offset += MAX_BATCH_SIZE) {
      const chunk = texts.slice(offset, offset + MAX_BATCH_SIZE);
      const vectors = await this._embedSubBatch(endpoint, chunk, taskType);
      allVectors.push(...vectors);
    }
    return allVectors;
  }

  async _embedSubBatch(endpoint, chunk, taskType) {
    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            requests: chunk.map((text) => ({
              model: `models/${this._model}`,
              content: { parts: [{ text }] },
              taskType,
              outputDimensionality: this._dimensions,
            })),
          }),
          signal: AbortSignal.timeout(20000),
        });

        if (res.status === 429 || res.status >= 500) {
          lastErr = mapGeminiEmbedError(res.status);
          if (attempt < MAX_RETRIES) {
            await delay(500 * 2 ** attempt);
            continue;
          }
          throw lastErr;
        }

        if (!res.ok) {
          throw mapGeminiEmbedError(res.status);
        }

        const data = await res.json();
        if (!Array.isArray(data?.embeddings) || data.embeddings.length !== chunk.length) {
          throw new EmbedderError('Invalid response from embedding provider', 502, false);
        }

        return data.embeddings.map((item) => {
          if (!Array.isArray(item?.values)) {
            throw new EmbedderError('Invalid embedding vector returned by provider', 502, false);
          }
          return item.values;
        });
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
