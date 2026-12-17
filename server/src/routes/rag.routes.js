import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as ragController from '../controllers/rag.controller.js';
import { requireRoomRole } from '../middleware/room.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  getIndexStatusSchema,
  searchRagSchema,
  triggerIndexSchema,
} from '../validators/rag.validator.js';

const router = Router({ mergeParams: true });

const indexRoomRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 3,
  keyGenerator: (req) => `rag-index:${req.params.roomId}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many re-index requests for this room. Please wait a minute.',
  },
});

const searchRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: (req) => `rag-search:${req.user?._id?.toString() || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many AI search requests. Please wait a moment.',
  },
});

router.post(
  '/index',
  validate(triggerIndexSchema),
  requireRoomRole('owner', 'editor'),
  indexRoomRateLimiter,
  ragController.triggerIndex
);

router.get('/index', validate(getIndexStatusSchema), ragController.getIndexStatus);

router.post('/search', searchRateLimiter, validate(searchRagSchema), ragController.searchCode);

export default router;

