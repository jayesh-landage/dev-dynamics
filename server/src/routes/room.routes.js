import { Router } from 'express';
import * as roomController from '../controllers/room.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { joinRoomRateLimiter } from '../middleware/rateLimit.middleware.js';
import { requireRoomMember, requireRoomRole } from '../middleware/room.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import activityRoutes from './activity.routes.js';
import aiRoutes from './ai.routes.js';
import debugRoutes from './debug.routes.js';
import fileRoutes from './file.routes.js';
import messageRoutes from './message.routes.js';
import ragRoutes from './rag.routes.js';
import runRoutes from './run.routes.js';
import snapshotRoutes from './snapshot.routes.js';
import {
  createRoomSchema,
  joinRoomSchema,
  listRoomsSchema,
  memberParamSchema,
  roomIdParamSchema,
  updateMemberRoleSchema,
  updateRoomSchema,
} from '../validators/room.validator.js';

const router = Router();

router.use(authenticate);

router.post('/', validate(createRoomSchema), roomController.createRoom);
router.get('/', validate(listRoomsSchema), roomController.listRooms);

router.get('/:roomId', validate(roomIdParamSchema), requireRoomMember, roomController.getRoom);

router.post(
  '/:roomId/duplicate',
  validate(roomIdParamSchema),
  requireRoomMember,
  roomController.duplicateRoom
);

router.post(
  '/:roomId/join',
  joinRoomRateLimiter,
  validate(joinRoomSchema),
  roomController.joinRoom
);

router.post(
  '/:roomId/leave',
  validate(roomIdParamSchema),
  requireRoomMember,
  roomController.leaveRoom
);

router.patch(
  '/:roomId',
  validate(updateRoomSchema),
  requireRoomMember,
  requireRoomRole('owner'),
  roomController.updateRoom
);

router.patch(
  '/:roomId/members/:userId',
  validate(updateMemberRoleSchema),
  requireRoomMember,
  requireRoomRole('owner'),
  roomController.changeMemberRole
);

router.delete(
  '/:roomId/members/:userId',
  validate(memberParamSchema),
  requireRoomMember,
  requireRoomRole('owner'),
  roomController.kickMember
);

router.delete(
  '/:roomId',
  validate(roomIdParamSchema),
  requireRoomMember,
  requireRoomRole('owner'),
  roomController.deleteRoom
);

router.use('/:roomId/files', fileRoutes);
router.use('/:roomId/messages', messageRoutes);
router.use('/:roomId/ai', validate(roomIdParamSchema), requireRoomMember, ragRoutes, aiRoutes);
router.use('/:roomId/debug', validate(roomIdParamSchema), requireRoomMember, debugRoutes);
router.use('/:roomId/snapshots', validate(roomIdParamSchema), requireRoomMember, snapshotRoutes);
router.use('/:roomId/activity', validate(roomIdParamSchema), requireRoomMember, activityRoutes);
router.use('/:roomId', runRoutes);

export default router;

