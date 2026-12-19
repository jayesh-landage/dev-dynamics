import { Router } from 'express';
import * as aiController from '../controllers/ai.controller.js';
import { requireRoomRole } from '../middleware/room.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  conversationParamSchema,
  shareAIMessageSchema,
  updateEditStatusSchema,
} from '../validators/ai.validator.js';
import { roomIdParamSchema } from '../validators/room.validator.js';

const router = Router({ mergeParams: true });

router.get('/conversations', validate(roomIdParamSchema), aiController.listConversations);
router.get(
  '/conversations/:id/messages',
  validate(conversationParamSchema),
  aiController.getConversationMessages
);
router.delete(
  '/conversations/:id',
  validate(conversationParamSchema),
  aiController.deleteConversation
);
router.post(
  '/edits/:editId/status',
  requireRoomRole('owner', 'editor'),
  validate(updateEditStatusSchema),
  aiController.updateEditStatus
);
router.post(
  '/messages/:messageId/share',
  validate(shareAIMessageSchema),
  aiController.shareMessageToChat
);

export default router;
