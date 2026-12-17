import * as chatService from '../services/chat.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listMessages = asyncHandler(async (req, res) => {
  const result = await chatService.listMessages(req.params.roomId, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const editMessage = asyncHandler(async (req, res) => {
  const message = await chatService.editMessage(
    req.params.roomId,
    req.params.messageId,
    req.user._id,
    req.body.text
  );

  res.status(200).json({
    success: true,
    data: { message },
  });
});

export const deleteMessage = asyncHandler(async (req, res) => {
  const result = await chatService.deleteMessage(
    req.params.roomId,
    req.params.messageId,
    req.user._id,
    req.roomRole
  );

  res.status(200).json({
    success: true,
    data: result,
  });
});

