import mongoose from 'mongoose';

export const RUN_STATUSES = ['queued', 'running', 'completed', 'failed', 'timeout', 'error'];

const runSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    language: {
      type: String,
      required: true,
    },
    entryFile: {
      type: String,
      required: true,
    },
    stdin: {
      type: String,
      default: '',
      maxlength: 10240,
    },
    status: {
      type: String,
      enum: RUN_STATUSES,
      default: 'queued',
      required: true,
    },
    stdout: {
      type: String,
      default: '',
    },
    stderr: {
      type: String,
      default: '',
    },
    compileOutput: {
      type: String,
      default: '',
    },
    truncated: {
      type: Boolean,
      default: false,
    },
    exitCode: {
      type: Number,
      default: null,
    },
    timeMs: {
      type: Number,
      default: null,
    },
    memoryKb: {
      type: Number,
      default: null,
    },
    shared: {
      type: Boolean,
      default: true,
    },
    source: {
      type: String,
      enum: ['browser', 'server'],
      default: 'browser',
    },
    finishedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

runSchema.index({ roomId: 1, createdAt: -1 });

export const Run = mongoose.model('Run', runSchema);

