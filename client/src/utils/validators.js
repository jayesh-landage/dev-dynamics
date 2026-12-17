import { z } from 'zod';

export const ROOM_LANGUAGES = [
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'cpp', label: 'C++' },
  { value: 'c', label: 'C' },
  { value: 'java', label: 'Java' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'php', label: 'PHP' },
  { value: 'ruby', label: 'Ruby' },
];

const ALLOWED_LANGUAGE_VALUES = ROOM_LANGUAGES.map((lang) => lang.value);

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(50, 'Name must be at most 50 characters'),
  email: z.string().trim().email('Please enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'Password must contain at least 1 letter')
    .regex(/[0-9]/, 'Password must contain at least 1 number'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const ROOM_TEMPLATES = [
  {
    value: 'blank',
    label: 'Blank',
    description: 'Single starter file for your chosen language',
  },
  {
    value: 'express-api',
    label: 'Express API',
    description: 'Node.js server boilerplate with package.json & routes',
    language: 'javascript',
  },
  {
    value: 'python-script',
    label: 'Python Script + Tests',
    description: 'main.py, helpers.py & unit tests',
    language: 'python',
  },
  {
    value: 'react-playground',
    label: 'React Playground',
    description: 'HTML/CSS/JSX starter components',
    language: 'javascript',
  },
  {
    value: 'cpp-hello',
    label: 'C++ Hello World',
    description: 'main.cpp + Makefile',
    language: 'cpp',
  },
];

const ALLOWED_TEMPLATE_VALUES = ROOM_TEMPLATES.map((t) => t.value);

export const createRoomSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Room name must be at least 2 characters')
    .max(60, 'Room name must be at most 60 characters'),
  description: z
    .string()
    .trim()
    .max(200, 'Description must be at most 200 characters')
    .optional()
    .default(''),
  language: z.enum(ALLOWED_LANGUAGE_VALUES).default('javascript'),
  template: z.enum(ALLOWED_TEMPLATE_VALUES).default('blank'),
  isPrivate: z.boolean().default(false),
  password: z.string().max(100, 'Password must be at most 100 characters').optional().default(''),
});

export const updateRoomSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Room name must be at least 2 characters')
    .max(60, 'Room name must be at most 60 characters'),
  description: z
    .string()
    .trim()
    .max(200, 'Description must be at most 200 characters')
    .optional()
    .default(''),
  language: z.enum(ALLOWED_LANGUAGE_VALUES),
  isPrivate: z.boolean(),
  password: z.string().max(100, 'Password must be at most 100 characters').optional().default(''),
});

export const joinRoomCodeSchema = z.object({
  roomInput: z.string().trim().min(1, 'Enter a room code or invite link'),
});
