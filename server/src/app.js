import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.middleware.js';
import { requestIdMiddleware } from './middleware/requestId.middleware.js';
import { sanitizeNoSql } from './middleware/sanitize.middleware.js';
import apiRoutes from './routes/index.js';
import { logger } from './utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.set('trust proxy', 1);
app.use(requestIdMiddleware);
app.use(
  pinoHttp({
    logger,
    genReqId: (req) => req.id,
    serializers: {
      req(req) {
        const rawUrl = req.url || '';
        const sanitizedUrl = rawUrl.startsWith('/yjs') ? rawUrl.split('?')[0] : rawUrl;
        return {
          id: req.id,
          method: req.method,
          url: sanitizedUrl,
        };
      },
    },
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    autoLogging: env.NODE_ENV !== 'test',
  })
);

const wsOrigin = env.CLIENT_URL.replace(/^http/, 'ws');

app.use(
  helmet({
    contentSecurityPolicy:
      env.NODE_ENV === 'production'
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: [
                "'self'",
                "'unsafe-inline'",
                "'unsafe-eval'",
                "'wasm-unsafe-eval'",
                'blob:',
                'https://cdn.jsdelivr.net',
                'https://unpkg.com',
              ],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
              workerSrc: ["'self'", 'blob:'],
              childSrc: ["'self'", 'blob:'],
              frameSrc: ["'self'", 'blob:'],
              imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
              fontSrc: ["'self'", 'data:', 'https://cdn.jsdelivr.net'],
              connectSrc: [
                "'self'",
                env.CLIENT_URL,
                wsOrigin,
                'https://cdn.jsdelivr.net',
                'https://unpkg.com',
              ],
              objectSrc: ["'none'"],
            },
          }
        : false,
  })
);

app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
    exposedHeaders: ['X-Request-Id', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(sanitizeNoSql);

app.use('/api', apiRoutes);

if (env.SERVE_CLIENT) {
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  app.use(
    '/assets',
    express.static(path.join(clientDistDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
    })
  );
  app.use(
    express.static(clientDistDir, {
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/socket.io') ||
      req.path.startsWith('/yjs')
    ) {
      return next();
    }
    return res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
