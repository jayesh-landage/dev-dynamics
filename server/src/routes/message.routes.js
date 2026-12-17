import { Router } from 'express';
import * as messageController from '../controllers/message.controller.js';
import { requireRoomMember } from '../middleware/room.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  editMessageSchema,
  listMessagesSchema,
  messageIdParamSchema,
} from '../validators/message.validator.js';

const router = Router({ mergeParams: true });

router.get('/', validate(listMessagesSchema), requireRoomMember, messageController.listMessages);
router.patch(
  '/:messageId',
  validate(editMessageSchema),
  requireRoomMember,
  messageController.editMessage
);
router.delete(
  '/:messageId',
  validate(messageIdParamSchema),
  requireRoomMember,
  messageController.deleteMessage
);

export default router;

