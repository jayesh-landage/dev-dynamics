import { setTimeout as delay } from 'node:timers/promises';
import { env } from '../../../config/env.js';
import { EmbedderError, EmbeddingProvider } from './embedder.interface.js';

const OLLAMA_EMBED_DIMS = {
  'nomic-embed-text': 768,
  'mxbai-embed-large': 1024,
  'all-minilm': 384,
};

const MAX_RETRIES = 3;

/**
 * Ollama embeddings provider (defaults to nomic-embed-text, 768 dims).
 * Applies "search_document: " / "search_query: " prefixes as required by nomic-embed-text.
 */
export class OllamaEmbedder extends EmbeddingProvider {
  constructor() {
    super();
    this._model = env.OLLAMA_EMBED_MODEL || 'nomic-embed-text';
    this._dimensions = OLLAMA_EMBED_DIMS[this._model] || 768;
  }

  get dimensions() {
    return this._dimensions;
  }

  get modelName() {
    return `ollama:${this._model}`;
  }

  /**
   * @param {string[]} texts
   * @param {{ type?: 'document' | 'query' }} [options]
   * @returns {Promise<number[][]>}
   */
  async embedBatch(texts, { type = 'document' } = {}) {
    if (!Array.isArray(texts) || texts.length === 0) return [];

    const prefix =
      this._model.includes('nomic')
        ? type === 'query'
          ? 'search_query: '
          : 'search_document: '
        : '';

    const prefixed = prefix ? texts.map((t) => `${prefix}${t}`) : texts;
    const baseUrl = env.OLLAMA_URL.replace(/\/+$/, '');

    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetch(`${baseUrl}/api/embed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: this._model,
            input: prefixed,
          }),
          signal: AbortSignal.timeout(25000),
        });

        if (res.status >= 500 || res.status === 429) {
          lastErr = new EmbedderError(`Ollama embedder error (HTTP ${res.status})`, 503, true);
          if (attempt < MAX_RETRIES) {
            await delay(500 * 2 ** attempt);
            continue;
          }
          throw lastErr;
        }

        if (!res.ok) {
          throw new EmbedderError(`Ollama embedder rejected request (HTTP ${res.status})`, 503, false);
        }

        const data = await res.json();
        if (!Array.isArray(data?.embeddings) || data.embeddings.length !== texts.length) {
          throw new EmbedderError('Invalid embeddings response from Ollama', 502, false);
        }

        return data.embeddings;
      } catch (err) {
        if (err instanceof EmbedderError && !err.retryable) {
          throw err;
        }
        lastErr =
          err instanceof EmbedderError
            ? err
            : new EmbedderError('AI index unavailable: Ollama unreachable', 503, true);
        if (attempt < MAX_RETRIES) {
          await delay(500 * 2 ** attempt);
          continue;
        }
      }
    }

    throw lastErr || new EmbedderError('AI index unavailable', 503, false);
  }
}

