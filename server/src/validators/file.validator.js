import { z } from 'zod';

const RESERVED_NAMES = new Set(['.git', '.', '..']);

const itemNameSchema = z
  .string({ required_error: 'Name is required' })
  .min(1, 'Name cannot be empty')
  .max(100, 'Name must be at most 100 characters')
  .refine((val) => val === val.trim(), {
    message: 'Name cannot have leading or trailing spaces',
  })
  .refine((val) => !val.includes('/') && !val.includes('\\') && !val.includes('..'), {
    message: 'Name cannot contain "/", "\\", or ".."',
  })
  .refine((val) => !RESERVED_NAMES.has(val.toLowerCase()), {
    message: 'This name is reserved',
  });

export const createFileSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
  }),
  body: z.object({
    name: itemNameSchema,
    type: z.enum(['file', 'folder']).default('file'),
    parentId: z.string().trim().min(1).nullable().optional().default(null),
  }),
});

export const updateFileSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
    fileId: z.string().trim().min(1),
  }),
  body: z
    .object({
      name: itemNameSchema.optional(),
      parentId: z.string().trim().min(1).nullable().optional(),
    })
    .refine((data) => data.name !== undefined || data.parentId !== undefined, {
      message: 'Provide a new name or parentId',
    }),
});

export const fileIdParamSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
    fileId: z.string().trim().min(1),
  }),
});

