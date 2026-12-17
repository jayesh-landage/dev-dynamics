import { env } from '../../../config/env.js';
import { LLMError, LLMProvider } from './llm.interface.js';

function mapMessagesToOllama(system, messages) {
  const out = [{ role: 'system', content: system }];

  for (const msg of messages) {
    if (msg.role === 'tool') {
      out.push({
        role: 'tool',
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
      });
    } else if (msg.role === 'assistant' && msg.toolCalls?.length) {
      out.push({
        role: 'assistant',
        content: msg.content || '',
        tool_calls: msg.toolCalls.map((tc) => ({
          function: {
            name: tc.name,
            arguments: tc.arguments || {},
          },
        })),
      });
    } else {
      out.push({ role: msg.role, content: msg.content || '' });
    }
  }
  return out;
}

export class OllamaLLMProvider extends LLMProvider {
  async streamChat({ system, messages, tools = [], signal, onToken, onToolCall }) {
    if (!env.LLM_MODEL) {
      throw new LLMError('AI model is not configured (LLM_MODEL)', 503);
    }

    const baseUrl = env.OLLAMA_URL.replace(/\/+$/, '');
    const body = {
      model: env.LLM_MODEL,
      messages: mapMessagesToOllama(system, messages),
      stream: true,
      options: {
        num_predict: env.AI_MAX_OUTPUT_TOKENS,
      },
    };

    if (tools.length > 0) {
      body.tools = tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }

    let res;
    try {
      res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new LLMError('AI service is unavailable', 503);
    }

    if (!res.ok) {
      throw new LLMError('AI service returned an error', 502);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let stopReason = 'stop';
    const usage = { inputTokens: 0, outputTokens: 0 };
    const toolCalls = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          continue;
        }

        if (parsed.message?.content) {
          fullText += parsed.message.content;
          onToken?.(parsed.message.content);
        }

        if (Array.isArray(parsed.message?.tool_calls)) {
          for (const tc of parsed.message.tool_calls) {
            const fn = tc.function || tc;
            const normalized = {
              id: tc.id || `ollama_call_${toolCalls.length + 1}`,
              name: fn.name,
              arguments:
                typeof fn.arguments === 'string'
                  ? JSON.parse(fn.arguments || '{}')
                  : fn.arguments || {},
            };
            toolCalls.push(normalized);
            onToolCall?.(normalized);
          }
        }

        if (parsed.done) {
          stopReason = parsed.done_reason || (toolCalls.length ? 'tool_calls' : 'stop');
          usage.inputTokens = parsed.prompt_eval_count || 0;
          usage.outputTokens = parsed.eval_count || 0;
        }
      }
    }

    return { text: fullText, toolCalls, usage, stopReason };
  }
}
