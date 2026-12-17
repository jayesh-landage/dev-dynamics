import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_unit';
  process.env.JWT_ACCESS_SECRET = 'unit-test-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'unit-test-refresh-secret-123456';
  process.env.LLM_PROVIDER = 'gemini';
  process.env.LLM_MODEL = 'gemini-2.5-flash';
  process.env.GEMINI_API_KEY = 'test-gemini-secret-key-xyz';
});

import { GeminiLLMProvider } from './gemini.llm.js';
import { LLMError } from './llm.interface.js';

function createSseResponse(chunks) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('GeminiLLMProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('streams SSE tokens, sends x-goog-api-key header (not URL), and collects usage', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}],"usageMetadata":{"promptTokenCount":12,"candidatesTokenCount":2}}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"world!"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":12,"candidatesTokenCount":5}}\n\n',
        'data: [DONE]\n\n',
      ])
    );
    vi.stubGlobal('fetch', fetchMock);

    const tokens = [];
    const provider = new GeminiLLMProvider();
    const result = await provider.streamChat({
      system: 'You are DevDynamics AI.',
      messages: [{ role: 'user', content: 'Hi' }],
      onToken: (t) => tokens.push(t),
    });

    expect(tokens).toEqual(['Hello ', 'world!']);
    expect(result.text).toBe('Hello world!');
    expect(result.stopReason).toBe('STOP');
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 5 });

    const [url, reqInit] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse'
    );
    expect(url).not.toContain('test-gemini-secret-key-xyz');
    expect(reqInit.headers['x-goog-api-key']).toBe('test-gemini-secret-key-xyz');

    const sentBody = JSON.parse(reqInit.body);
    expect(sentBody.systemInstruction.parts[0].text).toBe('You are DevDynamics AI.');
    expect(sentBody.contents).toEqual([{ role: 'user', parts: [{ text: 'Hi' }] }]);
  });

  it('maps tools to functionDeclarations and maps functionCall & tool history back', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"read_file","args":{"path":"index.js","startLine":1,"endLine":20}}}]},"finishReason":"STOP"}]}\n\n',
      ])
    );
    vi.stubGlobal('fetch', fetchMock);

    const onToolCall = vi.fn();
    const provider = new GeminiLLMProvider();
    const result = await provider.streamChat({
      system: 'System prompt',
      messages: [
        { role: 'user', content: 'Check index.js' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'c1', name: 'search_code', arguments: { query: 'app' } }],
        },
        {
          role: 'tool',
          toolCallId: 'c1',
          name: 'search_code',
          content: '{"chunks":[]}',
        },
      ],
      tools: [
        {
          name: 'read_file',
          description: 'Read a file',
          parameters: {
            $schema: 'http://json-schema.org/draft-07/schema#',
            type: 'object',
            additionalProperties: false,
            properties: {
              path: { type: 'string' },
            },
            required: ['path'],
          },
        },
      ],
      onToolCall,
    });

    expect(result.toolCalls).toEqual([
      {
        id: 'gemini_call_1',
        name: 'read_file',
        arguments: { path: 'index.js', startLine: 1, endLine: 20 },
      },
    ]);
    expect(onToolCall).toHaveBeenCalledTimes(1);

    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sentBody.tools[0].functionDeclarations[0]).toEqual({
      name: 'read_file',
      description: 'Read a file',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
      },
    });
    expect(sentBody.contents[1]).toEqual({
      role: 'model',
      parts: [{ functionCall: { name: 'search_code', args: { query: 'app' } } }],
    });
    expect(sentBody.contents[2]).toEqual({
      role: 'user',
      parts: [{ functionResponse: { name: 'search_code', response: { result: '{"chunks":[]}' } } }],
    });
  });

  it('maps 400/401/403/429/5xx to friendly LLMErrors without leaking secret or body', async () => {
    const provider = new GeminiLLMProvider();

    for (const [status, expectedCode] of [
      [400, 400],
      [401, 503],
      [403, 503],
      [429, 429],
      [502, 503],
    ]) {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({ error: { message: 'SENSITIVE_INTERNAL_DETAIL_KEY_LEAK' } }),
            { status }
          )
        )
      );

      let caught;
      try {
        await provider.streamChat({
          system: 'sys',
          messages: [{ role: 'user', content: 'hi' }],
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(LLMError);
      expect(caught.statusCode).toBe(expectedCode);
      expect(caught.message).not.toContain('SENSITIVE_INTERNAL_DETAIL_KEY_LEAK');
      expect(caught.message).not.toContain('test-gemini-secret-key-xyz');
      expect(caught.message).not.toContain('generativelanguage.googleapis.com');
    }
  });
});
