import * as runService from '../services/run.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const recordRun = asyncHandler(async (req, res) => {
  const run = await runService.recordBrowserRun(req.room, req.user, req.body);

  res.status(201).json({
    success: true,
    data: { run },
  });
});

export const listRuns = asyncHandler(async (req, res) => {
  const runs = await runService.listRuns(req.params.roomId, req.user._id, req.query.limit);

  res.status(200).json({
    success: true,
    data: { runs },
  });
});

export const getRun = asyncHandler(async (req, res) => {
  const run = await runService.getRunById(req.params.roomId, req.params.runId, req.user._id);

  res.status(200).json({
    success: true,
    data: { run },
  });
});
