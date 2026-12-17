import { env } from '../../../config/env.js';
import { LLMError, LLMProvider } from './llm.interface.js';

function mapMessagesToOpenAI(system, messages) {
  const out = [{ role: 'system', content: system }];

  for (const msg of messages) {
    if (msg.role === 'tool') {
      out.push({
        role: 'tool',
        tool_call_id: msg.toolCallId,
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
      });
    } else if (msg.role === 'assistant' && msg.toolCalls?.length) {
      out.push({
        role: 'assistant',
        content: msg.content || null,
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments || {}),
          },
        })),
      });
    } else {
      out.push({ role: msg.role, content: msg.content || '' });
    }
  }
  return out;
}

export class OpenAILLMProvider extends LLMProvider {
  async streamChat({ system, messages, tools = [], signal, onToken, onToolCall }) {
    if (!env.OPENAI_API_KEY) {
      throw new LLMError('AI service is not configured (missing API key)', 503);
    }
    if (!env.LLM_MODEL) {
      throw new LLMError('AI model is not configured (LLM_MODEL)', 503);
    }

    const body = {
      model: env.LLM_MODEL,
      messages: mapMessagesToOpenAI(system, messages),
      max_tokens: env.AI_MAX_OUTPUT_TOKENS,
      stream: true,
      stream_options: { include_usage: true },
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
      res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new LLMError('AI service is unavailable', 503);
    }

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new LLMError('AI provider authentication failed', 503);
      }
      if (res.status === 429) {
        throw new LLMError('AI provider rate limit reached. Please try again shortly.', 429);
      }
      throw new LLMError('AI service returned an error', 502);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let stopReason = 'stop';
    const usage = { inputTokens: 0, outputTokens: 0 };
    const toolAcc = new Map();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;

        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch {
          continue;
        }

        if (parsed.usage) {
          usage.inputTokens = parsed.usage.prompt_tokens || 0;
          usage.outputTokens = parsed.usage.completion_tokens || 0;
        }

        const choice = parsed.choices?.[0];
        if (!choice) continue;
        if (choice.finish_reason) stopReason = choice.finish_reason;

        const delta = choice.delta;
        if (delta?.content) {
          fullText += delta.content;
          onToken?.(delta.content);
        }

        if (Array.isArray(delta?.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            if (!toolAcc.has(idx)) {
              toolAcc.set(idx, {
                id: tc.id || `call_${idx}`,
                name: tc.function?.name || '',
                argsStr: '',
              });
            }
            const entry = toolAcc.get(idx);
            if (tc.id) entry.id = tc.id;
            if (tc.function?.name) entry.name = tc.function.name;
            if (tc.function?.arguments) entry.argsStr += tc.function.arguments;
          }
        }
      }
    }

    const toolCalls = [];
    for (const [, entry] of [...toolAcc.entries()].sort((a, b) => a[0] - b[0])) {
      let args = {};
      try {
        args = entry.argsStr ? JSON.parse(entry.argsStr) : {};
      } catch {
        args = {};
      }
      const normalized = { id: entry.id, name: entry.name, arguments: args };
      toolCalls.push(normalized);
      onToolCall?.(normalized);
    }

    return { text: fullText, toolCalls, usage, stopReason };
  }
}
