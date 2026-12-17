import mongoose from 'mongoose';
import { customAlphabet } from 'nanoid';

// Excludes visually ambiguous characters (0, O, 1, I, l) for shareable 8-char room codes
const generateRoomCode = customAlphabet(
  '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
  8
);

export const ROOM_LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'cpp',
  'c',
  'java',
  'go',
  'rust',
  'php',
  'ruby',
];

export const ROOM_ROLES = ['owner', 'editor', 'viewer'];

const memberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ROOM_ROLES,
      required: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const roomSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      unique: true,
      required: true,
      default: () => generateRoomCode(),
    },
    name: {
      type: String,
      required: [true, 'Room name is required'],
      trim: true,
      minlength: [2, 'Room name must be at least 2 characters'],
      maxlength: [60, 'Room name must be at most 60 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [200, 'Description must be at most 200 characters'],
      default: '',
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    language: {
      type: String,
      enum: ROOM_LANGUAGES,
      default: 'javascript',
    },
    isPrivate: {
      type: Boolean,
      default: false,
    },
    passwordHash: {
      type: String,
      select: false,
    },
    members: {
      type: [memberSchema],
      default: [],
      validate: {
        validator(members) {
          const owners = members.filter((m) => m.role === 'owner');
          return owners.length === 1;
        },
        message: 'A room must have exactly one owner in members',
      },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        if ('passwordHash' in ret) {
          ret.hasPassword = Boolean(ret.passwordHash);
          delete ret.passwordHash;
        }
        delete ret.__v;
        return ret;
      },
    },
  }
);

roomSchema.index({ ownerId: 1 });
roomSchema.index({ 'members.userId': 1 });

export const Room = mongoose.model('Room', roomSchema);

