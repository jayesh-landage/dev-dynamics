import * as roomService from '../services/room.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createRoom = asyncHandler(async (req, res) => {
  const room = await roomService.createRoom(req.user._id, req.body);

  res.status(201).json({
    success: true,
    data: { room },
  });
});

export const listRooms = asyncHandler(async (req, res) => {
  const result = await roomService.listRooms(req.user, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const duplicateRoom = asyncHandler(async (req, res) => {
  const room = await roomService.duplicateRoom(req.room, req.user);

  res.status(201).json({
    success: true,
    data: { room },
  });
});

export const getRoom = asyncHandler(async (req, res) => {
  const room = await roomService.getRoomDetails(req.room, req.user._id);

  res.status(200).json({
    success: true,
    data: { room },
  });
});

export const joinRoom = asyncHandler(async (req, res) => {
  const room = await roomService.joinRoom(req.params.roomId, req.user, req.body.password);

  res.status(200).json({
    success: true,
    data: { room },
  });
});

export const leaveRoom = asyncHandler(async (req, res) => {
  await roomService.leaveRoom(req.room, req.user._id);

  res.status(200).json({
    success: true,
    data: { message: 'Left room successfully' },
  });
});

export const updateRoom = asyncHandler(async (req, res) => {
  const room = await roomService.updateRoom(req.room, req.user._id, req.body);

  res.status(200).json({
    success: true,
    data: { room },
  });
});

export const changeMemberRole = asyncHandler(async (req, res) => {
  const room = await roomService.changeMemberRole(
    req.room,
    req.user._id,
    req.params.userId,
    req.body.role
  );

  res.status(200).json({
    success: true,
    data: { room },
  });
});

export const kickMember = asyncHandler(async (req, res) => {
  const room = await roomService.kickMember(req.room, req.user._id, req.params.userId);

  res.status(200).json({
    success: true,
    data: { room },
  });
});

export const deleteRoom = asyncHandler(async (req, res) => {
  await roomService.deleteRoom(req.room);

  res.status(200).json({
    success: true,
    data: { message: 'Room deleted successfully' },
  });
});

