import mongoose from 'mongoose';

const snapshotFileSchema = new mongoose.Schema(
  {
    path: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, enum: ['file', 'folder'], required: true },
    language: { type: String, default: 'plaintext' },
    content: { type: String, default: '' },
  },
  { _id: false }
);

const snapshotSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    label: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    kind: {
      type: String,
      enum: ['manual', 'auto', 'pre-restore'],
      default: 'manual',
    },
    files: {
      type: [snapshotFileSchema],
      default: [],
    },
    totalBytes: {
      type: Number,
      default: 0,
    },
    fileCount: {
      type: Number,
      default: 0,
    },
    contentHash: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

snapshotSchema.index({ roomId: 1, createdAt: -1 });

export const Snapshot = mongoose.model('Snapshot', snapshotSchema);
