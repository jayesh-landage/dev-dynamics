import { env } from '../../../config/env.js';
import { LLMError, LLMProvider } from './llm.interface.js';

function mapMessagesToAnthropic(messages) {
  const out = [];

  for (const msg of messages) {
    if (msg.role === 'tool') {
      const block = {
        type: 'tool_result',
        tool_use_id: msg.toolCallId,
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
      };
      const prev = out[out.length - 1];
      if (prev && prev.role === 'user' && Array.isArray(prev.content)) {
        prev.content.push(block);
      } else {
        out.push({ role: 'user', content: [block] });
      }
    } else if (msg.role === 'assistant' && msg.toolCalls?.length) {
      const blocks = [];
      if (msg.content) {
        blocks.push({ type: 'text', text: msg.content });
      }
      for (const tc of msg.toolCalls) {
        blocks.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.name,
          input: tc.arguments || {},
        });
      }
      out.push({ role: 'assistant', content: blocks });
    } else {
      out.push({ role: msg.role, content: msg.content || '' });
    }
  }
  return out;
}

export class AnthropicLLMProvider extends LLMProvider {
  async streamChat({ system, messages, tools = [], signal, onToken, onToolCall }) {
    if (!env.ANTHROPIC_API_KEY) {
      throw new LLMError('AI service is not configured (missing API key)', 503);
    }
    if (!env.LLM_MODEL) {
      throw new LLMError('AI model is not configured (LLM_MODEL)', 503);
    }

    const body = {
      model: env.LLM_MODEL,
      system,
      messages: mapMessagesToAnthropic(messages),
      max_tokens: env.AI_MAX_OUTPUT_TOKENS,
      stream: true,
    };

    if (tools.length > 0) {
      body.tools = tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }));
    }

    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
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
    let stopReason = 'end_turn';
    const usage = { inputTokens: 0, outputTokens: 0 };
    const activeBlocks = new Map();
    const toolCalls = [];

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
        if (!data) continue;

        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch {
          continue;
        }

        if (parsed.type === 'message_start' && parsed.message?.usage) {
          usage.inputTokens = parsed.message.usage.input_tokens || 0;
        } else if (parsed.type === 'message_delta') {
          if (parsed.delta?.stop_reason) stopReason = parsed.delta.stop_reason;
          if (parsed.usage?.output_tokens) usage.outputTokens = parsed.usage.output_tokens;
        } else if (parsed.type === 'content_block_start') {
          const cb = parsed.content_block;
          if (cb?.type === 'tool_use') {
            activeBlocks.set(parsed.index, {
              id: cb.id,
              name: cb.name,
              jsonStr: '',
            });
          }
        } else if (parsed.type === 'content_block_delta') {
          const delta = parsed.delta;
          if (delta?.type === 'text_delta' && delta.text) {
            fullText += delta.text;
            onToken?.(delta.text);
          } else if (delta?.type === 'input_json_delta' && delta.partial_json) {
            const block = activeBlocks.get(parsed.index);
            if (block) block.jsonStr += delta.partial_json;
          }
        } else if (parsed.type === 'content_block_stop') {
          const block = activeBlocks.get(parsed.index);
          if (block) {
            activeBlocks.delete(parsed.index);
            let args = {};
            try {
              args = block.jsonStr ? JSON.parse(block.jsonStr) : {};
            } catch {
              args = {};
            }
            const normalized = { id: block.id, name: block.name, arguments: args };
            toolCalls.push(normalized);
            onToolCall?.(normalized);
          }
        }
      }
    }

    return { text: fullText, toolCalls, usage, stopReason };
  }
}
