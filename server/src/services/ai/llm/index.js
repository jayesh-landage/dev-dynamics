import { env } from '../../../config/env.js';
import { AnthropicLLMProvider } from './anthropic.llm.js';
import { FakeLLMProvider } from './fake.llm.js';
import { GeminiLLMProvider } from './gemini.llm.js';
import { OllamaLLMProvider } from './ollama.llm.js';
import { OpenAILLMProvider } from './openai.llm.js';

let cachedProvider = null;
let cachedType = null;

/**
 * Returns the configured LLM provider singleton based on LLM_PROVIDER.
 * Honors E2E_FAKE_LLM=true ONLY when NODE_ENV === 'test'.
 * @returns {import('./llm.interface.js').LLMProvider}
 */
export function getLLMProvider() {
  if (env.NODE_ENV === 'test' && env.E2E_FAKE_LLM) {
    if (!cachedProvider || cachedType !== 'fake') {
      cachedType = 'fake';
      cachedProvider = new FakeLLMProvider();
    }
    return cachedProvider;
  }

  if (!cachedProvider || cachedType !== env.LLM_PROVIDER) {
    cachedType = env.LLM_PROVIDER;
    if (env.LLM_PROVIDER === 'anthropic') {
      cachedProvider = new AnthropicLLMProvider();
    } else if (env.LLM_PROVIDER === 'openai') {
      cachedProvider = new OpenAILLMProvider();
    } else if (env.LLM_PROVIDER === 'gemini') {
      cachedProvider = new GeminiLLMProvider();
    } else {
      cachedProvider = new OllamaLLMProvider();
    }
  }
  return cachedProvider;
}
