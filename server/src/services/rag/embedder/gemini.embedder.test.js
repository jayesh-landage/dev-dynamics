import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_unit';
  process.env.JWT_ACCESS_SECRET = 'unit-test-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'unit-test-refresh-secret-123456';
  process.env.EMBEDDING_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'test-gemini-embed-secret';
  process.env.GEMINI_EMBED_MODEL = 'gemini-embedding-001';
  process.env.GEMINI_EMBED_DIMENSIONS = '512';
});

import { EmbedderError } from './embedder.interface.js';
import { GeminiEmbedder } from './gemini.embedder.js';

describe('GeminiEmbedder', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sets dimensions and modelName from env and uses RETRIEVAL_DOCUMENT / RETRIEVAL_QUERY', async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          embeddings: body.requests.map((_, idx) => ({ values: [idx + 0.1, 0.2] })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const embedder = new GeminiEmbedder();
    expect(embedder.dimensions).toBe(512);
    expect(embedder.modelName).toBe('gemini:gemini-embedding-001');

    const docVecs = await embedder.embedBatch(['const a = 1;'], { type: 'document' });
    expect(docVecs).toEqual([[0.1, 0.2]]);

    const [url, docInit] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents'
    );
    expect(url).not.toContain('test-gemini-embed-secret');
    expect(docInit.headers['x-goog-api-key']).toBe('test-gemini-embed-secret');

    const docBody = JSON.parse(docInit.body);
    expect(docBody.requests[0]).toEqual({
      model: 'models/gemini-embedding-001',
      content: { parts: [{ text: 'const a = 1;' }] },
      taskType: 'RETRIEVAL_DOCUMENT',
      outputDimensionality: 512,
    });

    await embedder.embedBatch(['find a'], { type: 'query' });
    const queryBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(queryBody.requests[0].taskType).toBe('RETRIEVAL_QUERY');
    expect(queryBody.requests[0].outputDimensionality).toBe(512);
  });

  it('splits batches larger than 100 into multiple batchEmbedContents requests', async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          embeddings: body.requests.map((r) => ({ values: [r.content.parts[0].text.length] })),
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const embedder = new GeminiEmbedder();
    const inputs = Array.from({ length: 105 }, (_, i) => `item_${i}`);
    const vectors = await embedder.embedBatch(inputs, { type: 'document' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).requests).toHaveLength(100);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).requests).toHaveLength(5);
    expect(vectors).toHaveLength(105);
  });

  it('retries with backoff on 429 and succeeds when a later attempt returns 200', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":"rate limit"}', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ embeddings: [{ values: [0.5, 0.6] }] }), { status: 200 })
      );
    vi.stubGlobal('fetch', fetchMock);

    const embedder = new GeminiEmbedder();
    const vectors = await embedder.embedBatch(['hello'], { type: 'query' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(vectors).toEqual([[0.5, 0.6]]);
  });

  it('maps 400/401/403 without retrying and hides secrets/bodies', async () => {
    const embedder = new GeminiEmbedder();

    for (const [status, expectedCode] of [
      [400, 400],
      [401, 503],
      [403, 503],
    ]) {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response('{"error":{"message":"RAW_SECRET_PROVIDER_BODY"}}', { status })
      );
      vi.stubGlobal('fetch', fetchMock);

      let caught;
      try {
        await embedder.embedBatch(['hello']);
      } catch (err) {
        caught = err;
      }

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(caught).toBeInstanceOf(EmbedderError);
      expect(caught.statusCode).toBe(expectedCode);
      expect(caught.message).not.toContain('RAW_SECRET_PROVIDER_BODY');
      expect(caught.message).not.toContain('test-gemini-embed-secret');
    }
  });
});
