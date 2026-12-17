import mongoose from 'mongoose';
import { File } from '../models/File.js';
import { EmbedderError } from '../services/rag/embedder/embedder.interface.js';
import * as ragIndexer from '../services/rag/indexer.js';
import { retrieve } from '../services/rag/retriever.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function mapRagError(error) {
  if (error instanceof EmbedderError) {
    return new ApiError(error.statusCode || 503, error.message || 'Embedding service unavailable');
  }
  return error;
}

/**
 * POST /api/rooms/:roomId/ai/index
 * Enqueues a background full or incremental room re-index (owner/editor only).
 */
export const triggerIndex = asyncHandler(async (req, res) => {
  const { roomId } = req.params;
  const force = Boolean(req.body?.force);

  ragIndexer.ragQueue.enqueue({ kind: 'room', roomId, force });
  const status = await ragIndexer.getIndexStatus(roomId);

  res.status(202).json({
    success: true,
    data: {
      message: force ? 'Full room re-index queued' : 'Incremental room index queued',
      index: status,
    },
  });
});

/**
 * GET /api/rooms/:roomId/ai/index
 * Returns the current RAG index status for the room.
 */
export const getIndexStatus = asyncHandler(async (req, res) => {
  const { roomId } = req.params;
  await ragIndexer.ensureRoomIndexed(roomId);
  const status = await ragIndexer.getIndexStatus(roomId);

  res.status(200).json({
    success: true,
    data: { index: status },
  });
});

/**
 * POST /api/rooms/:roomId/ai/search
 * Performs keyword or hybrid retrieval scoped strictly to the room.
 */
export const searchCode = asyncHandler(async (req, res) => {
  const { roomId } = req.params;
  const { query, topK, currentFileId, selectedText, lastError } = req.body;

  let currentFile;
  if (currentFileId && mongoose.Types.ObjectId.isValid(currentFileId)) {
    const fileDoc = await File.findOne({ _id: currentFileId, roomId, type: 'file' })
      .select('path')
      .lean();
    currentFile = fileDoc?.path;
  }

  try {
    const result = await retrieve(roomId, query, {
      topK,
      currentFile,
      selectedText,
      lastError,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    throw mapRagError(error);
  }
});
