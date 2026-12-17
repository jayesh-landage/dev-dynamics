import { LLMProvider } from './llm.interface.js';

/**
 * Deterministic fake LLM provider used ONLY when NODE_ENV === 'test' and E2E_FAKE_LLM=true.
 * Extracts a real file path from the context prompt to emit valid citations and tool calls.
 */
export class FakeLLMProvider extends LLMProvider {
  async streamChat({ messages, onToken, onToolCall }) {
    const fullContext = messages.map((m) => String(m.content || '')).join('\n');
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    const hasToolResult = messages.some((m) => m.role === 'tool');

    const fileMatch = fullContext.match(/<file path="([^"]+)"/);
    const targetPath = fileMatch ? fileMatch[1] : 'main.js';

    if ((/fix|bug|error/i.test(lastUser) || /fix/i.test(fullContext)) && !hasToolResult) {
      const tc = {
        id: 'fake_call_1',
        name: 'propose_edit',
        arguments: {
          path: targetPath,
          startLine: 1,
          endLine: 1,
          newText: '// Fixed by DevDynamics AI\nconsole.log("Hello, DevDynamics!");',
          description: `Fix ${targetPath}`,
        },
      };
      onToolCall?.(tc);
      return {
        text: '',
        toolCalls: [tc],
        usage: { inputTokens: 25, outputTokens: 12 },
        stopReason: 'tool_use',
      };
    }

    const answer = hasToolResult
      ? `I have proposed a fix for [${targetPath}:1-1]. Review and apply the suggestion above.`
      : `Based on [${targetPath}:1-1], the entry point logs the greeting cleanly.`;

    for (const word of answer.split(' ')) {
      onToken?.(`${word} `);
    }

    return {
      text: answer,
      toolCalls: [],
      usage: { inputTokens: 30, outputTokens: 18 },
      stopReason: 'stop',
    };
  }
}
