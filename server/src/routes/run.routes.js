import { Router } from 'express';
import * as runController from '../controllers/run.controller.js';
import { requireRoomMember, requireRoomRole } from '../middleware/room.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { listRunsSchema, recordRunSchema, runIdParamSchema } from '../validators/run.validator.js';

const router = Router({ mergeParams: true });

router.post(
  '/runs',
  validate(recordRunSchema),
  requireRoomMember,
  requireRoomRole('owner', 'editor'),
  runController.recordRun
);

router.get('/runs', validate(listRunsSchema), requireRoomMember, runController.listRuns);
router.get('/runs/:runId', validate(runIdParamSchema), requireRoomMember, runController.getRun);

export default router;
