import { z } from 'zod';

export const debugSessionParamSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
    sessionId: z.string().min(1),
  }),
});

export const socketDebugPositionSchema = z.object({
  roomId: z.string().min(1),
  sessionId: z.string().min(1),
  step: z.number().int().min(0),
});

export const socketDebugHandoverSchema = z.object({
  roomId: z.string().min(1),
  sessionId: z.string().min(1),
  toUserId: z.string().min(1),
});

export const socketDebugSessionActionSchema = z.object({
  roomId: z.string().min(1),
  sessionId: z.string().min(1),
});
