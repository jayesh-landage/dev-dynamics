import { z } from 'zod';

export const triggerIndexSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
  }),
  body: z
    .object({
      force: z.boolean().optional().default(false),
    })
    .optional()
    .default({}),
});

export const getIndexStatusSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
  }),
});

export const searchRagSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
  }),
  body: z.object({
    query: z.string().trim().min(1, 'Query is required').max(2000, 'Query is too long'),
    topK: z.coerce.number().int().min(1).max(20).optional(),
    currentFileId: z.string().optional(),
    selectedText: z.string().max(4000).optional(),
    lastError: z.string().max(2000).optional(),
  }),
});

