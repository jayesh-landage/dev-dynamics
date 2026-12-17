import { Router } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import authRoutes from './auth.routes.js';
import roomRoutes from './room.routes.js';
import userRoutes from './user.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

router.get('/health/ready', async (_req, res) => {
  const mongoOk = mongoose.connection.readyState === 1;

  let embeddingStatus = 'not_configured';
  if (env.EMBEDDING_PROVIDER === 'openai') {
    embeddingStatus = env.OPENAI_API_KEY ? 'ok' : 'not_configured';
  } else if (env.EMBEDDING_PROVIDER === 'gemini') {
    embeddingStatus = env.GEMINI_API_KEY ? 'ok' : 'not_configured';
  } else if (env.EMBEDDING_PROVIDER === 'ollama') {
    embeddingStatus = env.OLLAMA_URL ? 'ok' : 'not_configured';
  }

  let llmStatus = 'not_configured';
  if (env.LLM_MODEL) {
    if (env.LLM_PROVIDER === 'openai') {
      llmStatus = env.OPENAI_API_KEY ? 'ok' : 'not_configured';
    } else if (env.LLM_PROVIDER === 'anthropic') {
      llmStatus = env.ANTHROPIC_API_KEY ? 'ok' : 'not_configured';
    } else if (env.LLM_PROVIDER === 'ollama') {
      llmStatus = env.OLLAMA_URL ? 'ok' : 'not_configured';
    } else if (env.LLM_PROVIDER === 'gemini') {
      llmStatus = env.GEMINI_API_KEY ? 'ok' : 'not_configured';
    }
  }

  const ready = mongoOk;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ok' : 'degraded',
    dependencies: {
      mongodb: mongoOk ? 'ok' : 'down',
      embedding: embeddingStatus,
      llm: llmStatus,
    },
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/rooms', roomRoutes);

export default router;
