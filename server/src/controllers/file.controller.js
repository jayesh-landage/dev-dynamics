import * as fileService from '../services/file.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listFiles = asyncHandler(async (req, res) => {
  const files = await fileService.listRoomFiles(req.params.roomId, req.room.language);

  res.status(200).json({
    success: true,
    data: { files },
  });
});

export const createFile = asyncHandler(async (req, res) => {
  const item = await fileService.createFileItem(req.params.roomId, req.user, req.body);

  res.status(201).json({
    success: true,
    data: { item },
  });
});

export const updateFile = asyncHandler(async (req, res) => {
  const item = await fileService.updateFileItem(
    req.params.roomId,
    req.params.fileId,
    req.user,
    req.body
  );

  res.status(200).json({
    success: true,
    data: { item },
  });
});

export const deleteFile = asyncHandler(async (req, res) => {
  const result = await fileService.deleteFileItem(req.params.roomId, req.params.fileId, req.user);

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const downloadProjectZip = asyncHandler(async (req, res) => {
  await fileService.streamRoomZip(req.room, res);
});
