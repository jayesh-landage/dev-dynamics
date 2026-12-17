import mongoose from 'mongoose';

const citationSchema = new mongoose.Schema(
  {
    filePath: { type: String, required: true },
    startLine: { type: Number, required: true },
    endLine: { type: Number, required: true },
    symbol: { type: String, default: null },
  },
  { _id: false }
);

const editProposalSchema = new mongoose.Schema(
  {
    editId: { type: String, required: true },
    filePath: { type: String, required: true },
    fileId: { type: String, default: null },
    startLine: { type: Number, required: true },
    endLine: { type: Number, required: true },
    originalText: { type: String, default: '' },
    newText: { type: String, required: true },
    description: { type: String, default: '' },
    createFile: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['proposed', 'applied', 'dismissed'],
      default: 'proposed',
    },
  },
  { _id: false }
);

const aiMessageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AIConversation',
      required: true,
      index: true,
    },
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
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      default: '',
    },
    action: {
      type: String,
      enum: ['ask', 'explain', 'fix', 'tests', 'refactor', 'comment', 'optimize'],
      default: 'ask',
    },
    citations: {
      type: [citationSchema],
      default: [],
    },
    edits: {
      type: [editProposalSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['streaming', 'complete', 'stopped', 'error'],
      default: 'complete',
    },
    errorMessage: {
      type: String,
      default: null,
      maxlength: 300,
    },
    usage: {
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
  }
);

aiMessageSchema.index({ conversationId: 1, createdAt: 1 });

export const AIMessage = mongoose.model('AIMessage', aiMessageSchema);
