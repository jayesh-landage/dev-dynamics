import mongoose from 'mongoose';
import { env } from '../config/env.js';

export const ACTIVITY_TYPES = [
  'member.joined',
  'member.left',
  'member.kicked',
  'member.role_changed',
  'room.updated',
  'file.created',
  'file.renamed',
  'file.moved',
  'file.deleted',
  'run.started',
  'debug.started',
  'debug.ended',
  'snapshot.created',
  'snapshot.restored',
  'ai.edit_applied',
];

const activitySchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    type: {
      type: String,
      enum: ACTIVITY_TYPES,
      required: true,
    },
    meta: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

activitySchema.index({ roomId: 1, createdAt: -1 });
activitySchema.index({ createdAt: 1 }, { expireAfterSeconds: env.ACTIVITY_TTL_DAYS * 86400 });

export const Activity = mongoose.model('Activity', activitySchema);
