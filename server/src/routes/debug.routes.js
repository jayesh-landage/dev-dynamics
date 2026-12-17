import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import * as debugController from '../controllers/debug.controller.js';
import { requireRoomRole } from '../middleware/room.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { debugSessionParamSchema } from '../validators/debug.validator.js';
import { roomIdParamSchema } from '../validators/room.validator.js';

const router = Router({ mergeParams: true });

const startDebugRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 6,
  keyGenerator: (req) => `debug-start:${req.user?._id?.toString() || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many debug sessions started. Please wait a minute.',
  },
});

router.post(
  '/sessions',
  requireRoomRole('owner', 'editor'),
  startDebugRateLimiter,
  express.raw({
    type: 'application/octet-stream',
    limit: env.DEBUG_MAX_TRACE_BYTES_GZ,
  }),
  debugController.createSession
);

router.get('/session', validate(roomIdParamSchema), debugController.getSession);

router.get(
  '/sessions/:sessionId/trace',
  validate(debugSessionParamSchema),
  debugController.getSessionTrace
);

router.delete(
  '/session',
  validate(roomIdParamSchema),
  requireRoomRole('owner', 'editor'),
  debugController.stopSession
);

export default router;
