import { env } from '../../../config/env.js';
import { LLMError, LLMProvider } from './llm.interface.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Strips JSON Schema keywords that Gemini's FunctionDeclaration schema rejects.
 * @param {unknown} node
 * @returns {unknown}
 */
function sanitizeSchemaForGemini(node) {
  if (Array.isArray(node)) {
    return node.map(sanitizeSchemaForGemini);
  }
  if (!node || typeof node !== 'object') {
    return node;
  }
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === '$schema' || key === 'additionalProperties') continue;
    out[key] = sanitizeSchemaForGemini(value);
  }
  return out;
}

/**
 * Maps internal normalized conversation history into Gemini `contents` turns.
 * Groups consecutive `tool` messages into a single `user` turn of `functionResponse` parts.
 * @param {Array<object>} messages
 * @returns {Array<object>}
 */
function mapMessagesToGemini(messages) {
  const contents = [];

  for (const msg of messages) {
    if (msg.role === 'tool') {
      const part = {
        functionResponse: {
          name: msg.name,
          response: {
            result: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
          },
        },
      };
      const prev = contents[contents.length - 1];
      if (prev && prev.role === 'user' && prev.parts.every((p) => p.functionResponse)) {
        prev.parts.push(part);
      } else {
        contents.push({ role: 'user', parts: [part] });
      }
      continue;
    }

    if (msg.role === 'assistant') {
      const parts = [];
      if (msg.content) {
        parts.push({ text: msg.content });
      }
      if (Array.isArray(msg.toolCalls)) {
        for (const tc of msg.toolCalls) {
          parts.push({
            functionCall: {
              name: tc.name,
              args: tc.arguments || {},
            },
          });
        }
      }
      if (parts.length === 0) {
        parts.push({ text: '' });
      }
      contents.push({ role: 'model', parts });
      continue;
    }

    contents.push({
      role: 'user',
      parts: [{ text: msg.content || '' }],
    });
  }

  return contents;
}

/**
 * Maps Gemini HTTP error status codes to safe client-facing LLMErrors.
 * Never exposes API keys, URLs, or raw provider error bodies.
 * @param {number} status
 * @returns {LLMError}
 */
function mapGeminiHttpError(status) {
  if (status === 400) {
    return new LLMError('Invalid AI request configuration', 400);
  }
  if (status === 401 || status === 403) {
    return new LLMError('AI provider authentication failed', 503);
  }
  if (status === 429) {
    return new LLMError('AI provider rate limit reached. Please try again shortly.', 429);
  }
  if (status >= 500) {
    return new LLMError('AI service is temporarily unavailable', 503);
  }
  return new LLMError('AI service returned an error', 502);
}

/**
 * Google Gemini REST streaming LLM provider.
 */
export class GeminiLLMProvider extends LLMProvider {
  async streamChat({ system, messages, tools = [], signal, onToken, onToolCall }) {
    if (!env.GEMINI_API_KEY) {
      throw new LLMError('AI service is not configured (missing API key)', 503);
    }
    if (!env.LLM_MODEL) {
      throw new LLMError('AI model is not configured (LLM_MODEL)', 503);
    }

    const modelId = env.LLM_MODEL.replace(/^models\//, '');
    const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;

    const body = {
      contents: mapMessagesToGemini(messages),
      generationConfig: {
        maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
      },
    };

    if (system) {
      body.systemInstruction = {
        parts: [{ text: system }],
      };
    }

    if (tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: sanitizeSchemaForGemini(t.parameters),
          })),
        },
      ];
    }

    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new LLMError('AI service is unavailable', 503);
    }

    if (!res.ok) {
      throw mapGeminiHttpError(res.status);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let stopReason = 'STOP';
    let callSeq = 0;
    const usage = { inputTokens: 0, outputTokens: 0 };
    const toolCalls = [];

    const processLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') return;

      let parsed;
      try {
        parsed = JSON.parse(data);
      } catch {
        return;
      }

      if (parsed.usageMetadata) {
        usage.inputTokens = parsed.usageMetadata.promptTokenCount || usage.inputTokens;
        usage.outputTokens = parsed.usageMetadata.candidatesTokenCount || usage.outputTokens;
      }

      const candidate = parsed.candidates?.[0];
      if (!candidate) return;
      if (candidate.finishReason) {
        stopReason = candidate.finishReason;
      }

      const parts = candidate.content?.parts;
      if (!Array.isArray(parts)) return;

      for (const part of parts) {
        if (typeof part.text === 'string' && part.text.length > 0 && !part.thought) {
          fullText += part.text;
          onToken?.(part.text);
        }
        if (part.functionCall) {
          callSeq += 1;
          const normalized = {
            id: `gemini_call_${callSeq}`,
            name: part.functionCall.name,
            arguments: part.functionCall.args || {},
          };
          toolCalls.push(normalized);
          onToolCall?.(normalized);
        }
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        processLine(rawLine);
      }
    }

    if (buffer.trim()) {
      processLine(buffer);
    }

    return { text: fullText, toolCalls, usage, stopReason };
  }
}
