import mongoose from 'mongoose';

const chunkSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    fileId: {
      type: String,
      required: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      default: 'plaintext',
    },
    startLine: {
      type: Number,
      required: true,
    },
    endLine: {
      type: Number,
      required: true,
    },
    symbol: {
      type: String,
      default: null,
    },
    text: {
      type: String,
      required: true,
    },
    hash: {
      type: String,
      required: true,
    },
    embedding: {
      type: [Number],
      select: false,
      default: undefined,
    },
    embeddingModel: {
      type: String,
      default: '',
    },
    indexedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    collection: 'chunks',
  }
);

chunkSchema.index({ roomId: 1, fileId: 1 });
chunkSchema.index({ roomId: 1, hash: 1 });
chunkSchema.index({ roomId: 1, fileId: 1, hash: 1 }, { unique: true });
chunkSchema.index(
  { text: 'text', filePath: 'text', symbol: 'text' },
  {
    default_language: 'english',
    // Prevent MongoDB from interpreting `language: "javascript"` / `"python"` as a text-index stemmer language
    language_override: 'textIndexLanguage',
  }
);

export const Chunk = mongoose.model('Chunk', chunkSchema);
