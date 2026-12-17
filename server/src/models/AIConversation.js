import mongoose from 'mongoose';

const aiConversationSchema = new mongoose.Schema(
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
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
  },
  {
    timestamps: true,
  }
);

aiConversationSchema.index({ roomId: 1, userId: 1, updatedAt: -1 });

export const AIConversation = mongoose.model('AIConversation', aiConversationSchema);
