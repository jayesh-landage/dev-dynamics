import { z } from 'zod';
import { ROOM_LANGUAGES } from '../models/Room.js';
import { ROOM_TEMPLATE_KEYS } from '../templates/roomTemplates.js';

export const createRoomSchema = z.object({
  body: z.object({
    name: z
      .string({ required_error: 'Room name is required' })
      .trim()
      .min(2, 'Room name must be at least 2 characters')
      .max(60, 'Room name must be at most 60 characters'),
    description: z
      .string()
      .trim()
      .max(200, 'Description must be at most 200 characters')
      .optional()
      .default(''),
    language: z.enum(ROOM_LANGUAGES).optional().default('javascript'),
    isPrivate: z.boolean().optional().default(false),
    password: z.string().max(100, 'Password must be at most 100 characters').optional(),
    template: z.enum(ROOM_TEMPLATE_KEYS).optional().default('blank'),
  }),
});

export const listRoomsSchema = z.object({
  query: z.object({
    search: z.string().trim().max(60).optional(),
    filter: z.enum(['all', 'owned', 'shared', 'favorites']).optional().default('all'),
    sort: z.enum(['recent', 'name', 'created']).optional().default('recent'),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(24),
  }),
});

export const roomIdParamSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1, 'Room ID is required'),
  }),
});

export const joinRoomSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1, 'Room ID is required'),
  }),
  body: z.object({
    password: z.string().max(100).optional(),
  }),
});

export const updateRoomSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1, 'Room ID is required'),
  }),
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(2, 'Room name must be at least 2 characters')
        .max(60, 'Room name must be at most 60 characters')
        .optional(),
      description: z
        .string()
        .trim()
        .max(200, 'Description must be at most 200 characters')
        .optional(),
      language: z.enum(ROOM_LANGUAGES).optional(),
      isPrivate: z.boolean().optional(),
      password: z.string().max(100, 'Password must be at most 100 characters').optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update',
    }),
});

export const updateMemberRoleSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1, 'Room ID is required'),
    userId: z.string().trim().min(1, 'User ID is required'),
  }),
  body: z.object({
    role: z.enum(['editor', 'viewer'], {
      required_error: 'Role must be editor or viewer',
    }),
  }),
});

export const memberParamSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1, 'Room ID is required'),
    userId: z.string().trim().min(1, 'User ID is required'),
  }),
});

