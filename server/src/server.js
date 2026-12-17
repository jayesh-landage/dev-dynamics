import http from 'node:http';
import mongoose from 'mongoose';
import { ensureIndexes } from '../scripts/ensureIndexes.js';
import app from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { markStaleStreamingMessagesAsError } from './services/ai/ai.service.js';
import { migrateLegacyFiles } from './services/file.service.js';
import { markStaleRagIndexesAsIdle } from './services/rag/indexer.js';
import { markStaleRunsAsError } from './services/run.service.js';
import { flushAllPendingAutoSnapshots } from './services/snapshot.service.js';
import { getIO, initSocketServer } from './services/socketServer.js';
import { initYjsServer } from './services/yjs/yjsServer.js';
import { logger } from './utils/logger.js';

const server = http.createServer(app);
initSocketServer(server);
const yjsServer = initYjsServer(server);

async function startServer() {
  await connectDB();
  if (env.NODE_ENV === 'development') {
    await ensureIndexes();
  }
  await migrateLegacyFiles();
  await markStaleRunsAsError();
  await markStaleRagIndexesAsIdle();
  await markStaleStreamingMessagesAsError();

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'DevDynamics server running');
    if (env.NODE_ENV === 'production' && env.COOKIE_SAMESITE === 'none') {
      logger.warn(
        'COOKIE_SAMESITE=none is enabled in production. Third-party cookies are often blocked; prefer a same-origin proxy (Vercel rewrites or SERVE_CLIENT=true).'
      );
    }
  });
}

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info({ signal }, 'Shutting down gracefully...');

  const forceTimer = setTimeout(() => {
    logger.error('Forced shutdown after 10s timeout');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    getIO()?.emit('server:restarting', { message: 'Server is restarting...' });
    await yjsServer.close();
    await flushAllPendingAutoSnapshots();
    await markStaleRunsAsError();
    getIO()?.close();
  } catch (error) {
    logger.error({ err: error }, 'Error during graceful shutdown');
  }

  server.close(async () => {
    try {
      await mongoose.connection.close();
    } finally {
      clearTimeout(forceTimer);
      logger.info('HTTP server and MongoDB connection closed');
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled Promise Rejection');
  shutdown('unhandledRejection');
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught Exception');
  shutdown('uncaughtException');
});

startServer();
