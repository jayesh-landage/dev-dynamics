import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_unit';
  process.env.JWT_ACCESS_SECRET = 'unit-test-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'unit-test-refresh-secret-123456';
  process.env.EMBEDDING_PROVIDER = 'none';
});

const mockDocs = [];

function matchesFilter(doc, filter) {
  if (filter.roomId && doc.roomId !== filter.roomId) return false;
  if (filter.filePath && doc.filePath !== filter.filePath) return false;
  if (filter.embedding?.$exists && !Array.isArray(doc.embedding)) return false;
  if (filter.$text?.$search) {
    const terms = filter.$text.$search.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = `${doc.text} ${doc.filePath} ${doc.symbol || ''}`.toLowerCase();
    return terms.some((t) => hay.includes(t));
  }
  if (Array.isArray(filter.$or)) {
    return filter.$or.some((cond) =>
      Object.entries(cond).some(([k, rx]) => rx instanceof RegExp && rx.test(doc[k] || ''))
    );
  }
  return true;
}

vi.mock('../../models/Chunk.js', () => ({
  Chunk: {
    find: vi.fn((filter = {}) => {
      const filtered = mockDocs.filter((d) => matchesFilter(d, filter)).map((d) => ({ ...d, score: 1.5 }));
      const chain = {
        sort: () => chain,
        limit: (n) => {
          filtered.splice(n);
          return chain;
        },
        select: () => chain,
        lean: async () => filtered,
      };
      return chain;
    }),
    countDocuments: vi.fn(async (filter = {}) => mockDocs.filter((d) => matchesFilter(d, filter)).length),
    exists: vi.fn(async (filter = {}) =>
      mockDocs.some((d) => matchesFilter(d, filter)) ? { _id: '1' } : null
    ),
  },
}));

const mockEmbedBatch = vi.fn();
let activeEmbedder = null;

vi.mock('./embedder/index.js', () => ({
  getEmbedder: () => activeEmbedder,
  getEmbeddingMode: () => (activeEmbedder ? 'hybrid' : 'keyword'),
}));

import * as chunkStore from './chunkStore.js';
import { fuseHybridResults, retrieve } from './retriever.js';

describe('chunkStore & retriever (MongoDB RAG)', () => {
  beforeEach(() => {
    mockDocs.length = 0;
    activeEmbedder = null;
    mockEmbedBatch.mockReset();

    mockDocs.push(
      {
        roomId: 'roomA',
        fileId: 'f1',
        filePath: 'auth.js',
        language: 'javascript',
        startLine: 1,
        endLine: 10,
        symbol: 'validateToken',
        text: 'export function validateToken(token) { return jwt.verify(token); }',
        hash: 'hA1',
        embedding: [1, 0, 0],
      },
      {
        roomId: 'roomB',
        fileId: 'f2',
        filePath: 'secret.js',
        language: 'javascript',
        startLine: 1,
        endLine: 5,
        symbol: 'validateTokenSecret',
        text: 'export function validateTokenSecret() { return "ROOM_B_SECRET"; }',
        hash: 'hB1',
        embedding: [1, 0, 0],
      }
    );
  });

  it('enforces strict room isolation on keywordSearch and vectorSearch', async () => {
    const kwHits = await chunkStore.keywordSearch('roomA', 'validateToken', { topK: 10 });
    expect(kwHits.length).toBe(1);
    expect(kwHits[0].filePath).toBe('auth.js');
    expect(kwHits.some((c) => c.text.includes('ROOM_B_SECRET'))).toBe(false);

    const vecHits = await chunkStore.vectorSearch('roomA', [1, 0, 0], { topK: 10 });
    expect(vecHits.length).toBe(1);
    expect(vecHits[0].filePath).toBe('auth.js');
  });

  it('retrieves using keyword mode when no embedding provider is configured', async () => {
    const res = await retrieve('roomA', 'where do we validate the token');
    expect(res.mode).toBe('keyword');
    expect(res.chunks.length).toBe(1);
    expect(res.chunks[0].filePath).toBe('auth.js');
  });

  it('uses hybrid RRF ranking when embedder succeeds, and falls back to keyword on failure', async () => {
    activeEmbedder = {
      modelName: 'mock:embed',
      dimensions: 3,
      embedBatch: mockEmbedBatch,
    };

    mockEmbedBatch.mockResolvedValueOnce([[1, 0, 0]]);
    const hybridRes = await retrieve('roomA', 'validateToken');
    expect(hybridRes.mode).toBe('hybrid');
    expect(hybridRes.chunks[0].filePath).toBe('auth.js');

    // Simulate embedder failure -> graceful fallback to keyword mode
    mockEmbedBatch.mockRejectedValueOnce(new Error('Provider 429'));
    const fallbackRes = await retrieve('roomA', 'validateToken');
    expect(fallbackRes.mode).toBe('keyword');
    expect(fallbackRes.chunks.length).toBe(1);
    expect(fallbackRes.chunks[0].filePath).toBe('auth.js');
  });

  it('fuses keyword and vector candidates with Reciprocal Rank Fusion', () => {
    const fused = fuseHybridResults(
      [{ fileId: '1', filePath: 'a.js', startLine: 1, endLine: 5, hash: 'h1', score: 1 }],
      [
        { fileId: '2', filePath: 'b.js', startLine: 1, endLine: 5, hash: 'h2', score: 0.9 },
        { fileId: '1', filePath: 'a.js', startLine: 1, endLine: 5, hash: 'h1', score: 0.8 },
      ]
    );
    expect(fused[0].filePath).toBe('a.js');
    expect(fused[0].score).toBe(1);
  });
});
