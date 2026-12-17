import * as aiService from '../services/ai/ai.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * GET /api/rooms/:roomId/ai/conversations
 */
export const listConversations = asyncHandler(async (req, res) => {
  const conversations = await aiService.listConversations(
    req.params.roomId,
    req.user._id.toString()
  );
  res.status(200).json({
    success: true,
    data: { conversations },
  });
});

/**
 * GET /api/rooms/:roomId/ai/conversations/:id/messages
 */
export const getConversationMessages = asyncHandler(async (req, res) => {
  const result = await aiService.getConversationMessages(
    req.params.roomId,
    req.user._id.toString(),
    req.params.id
  );
  res.status(200).json({
    success: true,
    data: result,
  });
});

/**
 * DELETE /api/rooms/:roomId/ai/conversations/:id
 */
export const deleteConversation = asyncHandler(async (req, res) => {
  await aiService.deleteConversation(
    req.params.roomId,
    req.user._id.toString(),
    req.params.id
  );
  res.status(200).json({
    success: true,
    data: { deleted: true },
  });
});

/**
 * POST /api/rooms/:roomId/ai/edits/:editId/status
 */
export const updateEditStatus = asyncHandler(async (req, res) => {
  const result = await aiService.updateEditStatus(
    req.params.roomId,
    req.user._id.toString(),
    req.params.editId,
    req.body.status
  );
  res.status(200).json({
    success: true,
    data: result,
  });
});

/**
 * POST /api/rooms/:roomId/ai/messages/:messageId/share
 */
export const shareMessageToChat = asyncHandler(async (req, res) => {
  const message = await aiService.shareMessageToChat(
    req.params.roomId,
    req.user._id.toString(),
    req.params.messageId
  );
  res.status(201).json({
    success: true,
    data: { message },
  });
});
