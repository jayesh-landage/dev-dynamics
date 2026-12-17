import { z } from 'zod';

export const listActivitySchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
  }),
  query: z.object({
    before: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).optional().default(30),
    category: z.enum(['all', 'files', 'runs', 'members', 'snapshots']).optional().default('all'),
  }),
});
