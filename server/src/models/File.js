import mongoose from 'mongoose';
import { ROOM_LANGUAGES } from './Room.js';

export const FILE_LANGUAGES = [
  ...ROOM_LANGUAGES,
  'json',
  'markdown',
  'html',
  'css',
  'yaml',
  'plaintext',
];

const fileSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['file', 'folder'],
      default: 'file',
      required: true,
    },
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      default: null,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    path: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    language: {
      type: String,
      enum: FILE_LANGUAGES,
      default: 'plaintext',
    },
    content: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

fileSchema.index({ roomId: 1, path: 1 }, { unique: true });
fileSchema.index({ roomId: 1, parentId: 1 });

export const File = mongoose.model('File', fileSchema);
