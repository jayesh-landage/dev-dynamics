import * as snapshotService from '../services/snapshot.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listSnapshots = asyncHandler(async (req, res) => {
  const snapshots = await snapshotService.listSnapshots(req.params.roomId);
  res.status(200).json({ success: true, data: { snapshots } });
});

export const createSnapshot = asyncHandler(async (req, res) => {
  const snapshot = await snapshotService.createSnapshot(req.params.roomId, req.user, {
    label: req.body?.label,
    kind: 'manual',
  });
  res.status(201).json({ success: true, data: { snapshot } });
});

export const getSnapshot = asyncHandler(async (req, res) => {
  const snapshot = await snapshotService.getSnapshot(req.params.roomId, req.params.snapshotId);
  res.status(200).json({ success: true, data: { snapshot } });
});

export const downloadSnapshot = asyncHandler(async (req, res) => {
  await snapshotService.downloadSnapshotZip(req.params.roomId, req.params.snapshotId, res);
});

export const restoreSnapshot = asyncHandler(async (req, res) => {
  const result = await snapshotService.restoreSnapshot(
    req.room,
    req.user,
    req.params.snapshotId,
    req.body
  );
  res.status(200).json({ success: true, data: result });
});

export const deleteSnapshot = asyncHandler(async (req, res) => {
  await snapshotService.deleteSnapshot(req.room, req.user, req.params.snapshotId);
  res.status(200).json({ success: true, data: { deleted: true } });
});
