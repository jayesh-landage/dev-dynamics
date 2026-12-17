import { z } from 'zod';

export const ALLOWED_REACTIONS = ['👍', '❤️', '😂', '🎉', '🚀', '👀'];

/**
 * Strips ASCII control characters (preserving \n and \t) and trims whitespace.
 * @param {string} raw
 * @returns {string}
 */
export function sanitizeMessageText(raw) {
  // eslint-disable-next-line no-control-regex
  return String(raw || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
}

export const listMessagesSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
  }),
  query: z.object({
    before: z.string().trim().optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(30),
  }),
});

export const editMessageSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
    messageId: z.string().trim().min(1),
  }),
  body: z.object({
    text: z
      .string({ required_error: 'Message text is required' })
      .transform(sanitizeMessageText)
      .refine((val) => val.length >= 1, { message: 'Message cannot be empty' })
      .refine((val) => val.length <= 4000, {
        message: 'Message must be at most 4000 characters',
      }),
  }),
});

export const messageIdParamSchema = z.object({
  params: z.object({
    roomId: z.string().trim().min(1),
    messageId: z.string().trim().min(1),
  }),
});

export const socketSendChatSchema = z.object({
  roomId: z.string().trim().min(1),
  text: z
    .string({ required_error: 'Message text is required' })
    .transform(sanitizeMessageText)
    .refine((val) => val.length >= 1, { message: 'Message cannot be empty' })
    .refine((val) => val.length <= 4000, {
      message: 'Message must be at most 4000 characters',
    }),
  type: z.enum(['text', 'code']).optional().default('text'),
  language: z.string().trim().max(40).optional(),
  tempId: z.string().trim().max(100).optional(),
});

export const socketReactSchema = z.object({
  roomId: z.string().trim().min(1),
  messageId: z.string().trim().min(1),
  emoji: z.enum(ALLOWED_REACTIONS),
});

