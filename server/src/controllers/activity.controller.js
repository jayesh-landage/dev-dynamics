import * as activityService from '../services/activity.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * GET /api/rooms/:roomId/activity
 */
export const listActivity = asyncHandler(async (req, res) => {
  const result = await activityService.listActivity(req.params.roomId, req.query);
  res.status(200).json({
    success: true,
    data: result,
  });
});
