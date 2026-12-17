import { z } from 'zod';

export const recordRunSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
  }),
  body: z.object({
    fileId: z.string({ required_error: 'fileId is required' }).trim().min(1),
    language: z.enum(['javascript', 'python']),
    stdin: z
      .string()
      .max(10240, 'Standard input must be at most 10 KB')
      .optional()
      .default(''),
    shared: z.boolean().optional().default(true),
    status: z.enum(['completed', 'failed', 'timeout', 'error']),
    stdout: z.string().optional().default(''),
    stderr: z.string().optional().default(''),
    truncated: z.boolean().optional().default(false),
    exitCode: z.number().int().min(-1).max(255).nullable().optional().default(null),
    timeMs: z.number().min(0).max(600000).nullable().optional().default(null),
  }),
});

export const listRunsSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
  }),
  query: z.object({
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  }),
});

export const runIdParamSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
    runId: z.string().trim().min(1),
  }),
});
