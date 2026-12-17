import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as snapshotController from '../controllers/snapshot.controller.js';
import { requireRoomRole } from '../middleware/room.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { roomIdParamSchema } from '../validators/room.validator.js';
import {
  createSnapshotSchema,
  restoreSnapshotSchema,
  snapshotParamSchema,
} from '../validators/snapshot.validator.js';

const router = Router({ mergeParams: true });

const createSnapshotRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `snap-create:${req.user?._id?.toString() || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Snapshot limit reached (10 per hour). Please wait before saving another.',
  },
});

const restoreSnapshotRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `snap-restore:${req.params.roomId}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Restore limit reached (5 per hour per room). Please wait.',
  },
});

router.get('/', validate(roomIdParamSchema), snapshotController.listSnapshots);

router.post(
  '/',
  requireRoomRole('owner', 'editor'),
  createSnapshotRateLimiter,
  validate(createSnapshotSchema),
  snapshotController.createSnapshot
);

router.get('/:snapshotId', validate(snapshotParamSchema), snapshotController.getSnapshot);

router.get(
  '/:snapshotId/download',
  validate(snapshotParamSchema),
  snapshotController.downloadSnapshot
);

router.post(
  '/:snapshotId/restore',
  requireRoomRole('owner', 'editor'),
  restoreSnapshotRateLimiter,
  validate(restoreSnapshotSchema),
  snapshotController.restoreSnapshot
);

router.delete(
  '/:snapshotId',
  requireRoomRole('owner', 'editor'),
  validate(snapshotParamSchema),
  snapshotController.deleteSnapshot
);

export default router;
