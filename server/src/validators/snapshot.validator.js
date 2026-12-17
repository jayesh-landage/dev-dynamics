import { z } from 'zod';

export const createSnapshotSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
  }),
  body: z
    .object({
      label: z.string().trim().max(80, 'Label must be at most 80 characters').optional(),
    })
    .optional()
    .default({}),
});

export const snapshotParamSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
    snapshotId: z.string().min(1),
  }),
});

export const restoreSnapshotSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
    snapshotId: z.string().min(1),
  }),
  body: z.object({
    mode: z.enum(['replace', 'files']),
    paths: z.array(z.string().min(1)).optional(),
  }),
});
