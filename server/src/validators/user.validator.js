import { z } from 'zod';

export const favoriteParamSchema = z.object({
  params: z.object({
    roomId: z.string().min(1),
  }),
});

export const updateProfileSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(50).optional(),
      color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code')
        .optional(),
    })
    .refine((d) => d.name !== undefined || d.color !== undefined, {
      message: 'Provide at least name or color to update',
    }),
});

export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .max(128)
      .regex(/^(?=.*[A-Za-z])(?=.*\d).+$/, 'Password must include at least 1 letter and 1 number'),
  }),
});

export const deleteAccountSchema = z.object({
  body: z.object({
    email: z.string().email('Valid email confirmation is required'),
    password: z.string().min(1, 'Password is required'),
  }),
});
