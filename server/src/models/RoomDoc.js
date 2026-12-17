import mongoose from 'mongoose';

const roomDocSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      unique: true,
    },
    state: {
      type: Buffer,
      required: true,
    },
  },
  {
    timestamps: { createdAt: false, updatedAt: true },
  }
);

export const RoomDoc = mongoose.model('RoomDoc', roomDocSchema);

