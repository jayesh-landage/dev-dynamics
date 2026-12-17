import { Router } from 'express';
import * as fileController from '../controllers/file.controller.js';
import { requireRoomMember, requireRoomRole } from '../middleware/room.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  createFileSchema,
  fileIdParamSchema,
  updateFileSchema,
} from '../validators/file.validator.js';
import { roomIdParamSchema } from '../validators/room.validator.js';

const router = Router({ mergeParams: true });

router.get('/', validate(roomIdParamSchema), requireRoomMember, fileController.listFiles);
router.get(
  '/download',
  validate(roomIdParamSchema),
  requireRoomMember,
  fileController.downloadProjectZip
);

router.post(
  '/',
  validate(createFileSchema),
  requireRoomMember,
  requireRoomRole('owner', 'editor'),
  fileController.createFile
);

router.patch(
  '/:fileId',
  validate(updateFileSchema),
  requireRoomMember,
  requireRoomRole('owner', 'editor'),
  fileController.updateFile
);

router.delete(
  '/:fileId',
  validate(fileIdParamSchema),
  requireRoomMember,
  requireRoomRole('owner', 'editor'),
  fileController.deleteFile
);

export default router;
