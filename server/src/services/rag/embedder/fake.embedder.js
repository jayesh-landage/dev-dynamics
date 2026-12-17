import { EmbeddingProvider } from './embedder.interface.js';

/**
 * Deterministic fake embedder used ONLY when NODE_ENV === 'test' and E2E_FAKE_EMBEDDER=true.
 */
export class FakeEmbedder extends EmbeddingProvider {
  get dimensions() {
    return 16;
  }

  get modelName() {
    return 'fake:test-embed';
  }

  async embedBatch(texts) {
    if (!Array.isArray(texts) || texts.length === 0) return [];
    return texts.map((text) => {
      const vec = new Array(16).fill(0);
      for (let i = 0; i < text.length; i++) {
        vec[i % 16] += (text.charCodeAt(i) % 31) / 100;
      }
      const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
      return vec.map((v) => Number((v / norm).toFixed(6)));
    });
  }
}
