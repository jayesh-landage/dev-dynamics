import * as debugService from '../services/debug/debug.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * POST /api/rooms/:roomId/debug/sessions
 * Accepts raw gzipped JSON trace (Content-Type: application/octet-stream).
 */
export const createSession = asyncHandler(async (req, res) => {
  const session = await debugService.createSession(req.room, req.user, req.body);
  res.status(201).json({
    success: true,
    data: { session },
  });
});

/**
 * GET /api/rooms/:roomId/debug/session
 */
export const getSession = asyncHandler(async (req, res) => {
  const session = debugService.getSession(req.params.roomId);
  res.status(200).json({
    success: true,
    data: { session },
  });
});

/**
 * GET /api/rooms/:roomId/debug/sessions/:sessionId/trace
 * Streams back the stored gzipped trace JSON.
 */
export const getSessionTrace = asyncHandler(async (req, res) => {
  const gzBuffer = debugService.getSessionTraceGz(req.params.roomId, req.params.sessionId);
  res.setHeader('Content-Encoding', 'gzip');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(gzBuffer);
});

/**
 * DELETE /api/rooms/:roomId/debug/session
 */
export const stopSession = asyncHandler(async (req, res) => {
  debugService.stopSession(req.room, req.user);
  res.status(200).json({
    success: true,
    data: { stopped: true },
  });
});
