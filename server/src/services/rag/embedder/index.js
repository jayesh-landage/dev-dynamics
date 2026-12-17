import { env } from '../../../config/env.js';
import { FakeEmbedder } from './fake.embedder.js';
import { GeminiEmbedder } from './gemini.embedder.js';
import { OllamaEmbedder } from './ollama.embedder.js';
import { OpenAIEmbedder } from './openai.embedder.js';

let cachedEmbedder = null;
let cachedProvider = null;

/**
 * Returns the configured embedding provider singleton, or null when EMBEDDING_PROVIDER is "none"/empty.
 * Honors E2E_FAKE_EMBEDDER=true ONLY when NODE_ENV === 'test'.
 * @returns {import('./embedder.interface.js').EmbeddingProvider | null}
 */
export function getEmbedder() {
  if (env.NODE_ENV === 'test' && env.E2E_FAKE_EMBEDDER) {
    if (!cachedEmbedder || cachedProvider !== 'fake') {
      cachedProvider = 'fake';
      cachedEmbedder = new FakeEmbedder();
    }
    return cachedEmbedder;
  }

  const provider = (env.EMBEDDING_PROVIDER || 'none').toLowerCase();
  if (provider === 'none' || provider === '') {
    cachedEmbedder = null;
    cachedProvider = provider;
    return null;
  }

  if (!cachedEmbedder || cachedProvider !== provider) {
    cachedProvider = provider;
    if (provider === 'openai') {
      cachedEmbedder = new OpenAIEmbedder();
    } else if (provider === 'gemini') {
      cachedEmbedder = new GeminiEmbedder();
    } else {
      cachedEmbedder = new OllamaEmbedder();
    }
  }
  return cachedEmbedder;
}

/**
 * Returns the active RAG retrieval mode based on whether an embedding provider is configured.
 * @returns {'keyword' | 'hybrid'}
 */
export function getEmbeddingMode() {
  return getEmbedder() ? 'hybrid' : 'keyword';
}
