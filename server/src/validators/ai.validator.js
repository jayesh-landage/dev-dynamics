import { z } from 'zod';

const ACTIONS = ['ask', 'explain', 'fix', 'tests', 'refactor', 'comment', 'optimize'];

export const conversationParamSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
    id: z.string().min(1),
  }),
});

export const updateEditStatusSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
    editId: z.string().min(1),
  }),
  body: z.object({
    status: z.enum(['applied', 'dismissed']),
  }),
});

export const shareAIMessageSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
    messageId: z.string().min(1),
  }),
});

export const socketAiAskSchema = z.object({
  roomId: z.string().min(1),
  conversationId: z.string().optional().nullable(),
  question: z
    .string()
    .trim()
    .min(1, 'Question is required')
    .max(4000, 'Question must be at most 4000 characters'),
  action: z.enum(ACTIONS).optional().default('ask'),
  currentFileId: z.string().optional().nullable(),
  selection: z
    .object({
      startLine: z.coerce.number().int().min(1),
      endLine: z.coerce.number().int().min(1),
    })
    .optional()
    .nullable(),
  includeLastRun: z.boolean().optional().default(true),
  includeDebugState: z
    .object({
      sessionId: z.string().min(1),
      step: z.coerce.number().int().min(0),
    })
    .optional()
    .nullable(),
  requestId: z.string().optional(),
});
