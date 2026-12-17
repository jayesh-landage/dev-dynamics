import mongoose from 'mongoose';

const ragIndexSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['idle', 'indexing', 'error'],
      default: 'idle',
    },
    filesIndexed: {
      type: Number,
      default: 0,
    },
    chunksIndexed: {
      type: Number,
      default: 0,
    },
    lastIndexedAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 300,
    },
    embeddingModel: {
      type: String,
      default: '',
    },
    needsFullReindex: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

export const RagIndex = mongoose.model('RagIndex', ragIndexSchema);

