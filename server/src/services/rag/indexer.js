import { env } from '../../config/env.js';
import { File } from '../../models/File.js';
import { RagIndex } from '../../models/RagIndex.js';
import { logger } from '../../utils/logger.js';
import { getIO, getRoomChannel } from '../socketServer.js';
import { chunkFile, formatChunkForEmbedding } from './chunker.js';
import { getEmbedder, getEmbeddingMode } from './embedder/index.js';
import * as chunkStore from './chunkStore.js';

const EMBED_BATCH_SIZE = 64;
const QUEUE_CONCURRENCY = 2;

/**
 * @typedef {Object} RagJob
 * @property {'file'|'room'} kind
 * @property {string} roomId
 * @property {string} [fileId]
 * @property {boolean} [force]
 */

/**
 * In-memory RAG indexing queue with global concurrency 2 and per-room locking.
 * Designed with a simple enqueue() contract so BullMQ + Redis can replace it later.
 */
class InMemoryRagQueue {
  constructor(concurrency = QUEUE_CONCURRENCY) {
    this.concurrency = concurrency;
    this.activeCount = 0;
    this.activeRooms = new Set();
    /** @type {Array<RagJob>} */
    this.pending = [];
  }

  /**
   * Enqueues an index job; newer file jobs for the same (roomId, fileId) replace older pending ones.
   * @param {RagJob} job
   */
  enqueue(job) {
    if (job.kind === 'file') {
      const idx = this.pending.findIndex(
        (p) => p.kind === 'file' && p.roomId === job.roomId && p.fileId === job.fileId
      );
      if (idx !== -1) {
        this.pending[idx] = job;
      } else {
        this.pending.push(job);
      }
    } else {
      const hasPendingRoom = this.pending.some(
        (p) => p.kind === 'room' && p.roomId === job.roomId
      );
      if (!hasPendingRoom) {
        this.pending.push(job);
      }
    }
    this._drain();
  }

  _drain() {
    while (this.activeCount < this.concurrency) {
      const nextIdx = this.pending.findIndex((job) => !this.activeRooms.has(job.roomId));
      if (nextIdx === -1) break;

      const [job] = this.pending.splice(nextIdx, 1);
      this.activeCount += 1;
      this.activeRooms.add(job.roomId);

      this._runJob(job).finally(() => {
        this.activeCount -= 1;
        this.activeRooms.delete(job.roomId);
        this._drain();
      });
    }
  }

  async _runJob(job) {
    try {
      if (job.kind === 'file') {
        await indexFile(job.roomId, job.fileId);
      } else {
        await indexRoom(job.roomId, { force: Boolean(job.force) });
      }
    } catch (error) {
      if (env.NODE_ENV !== 'production') {
        logger.warn({ kind: job.kind, roomId: job.roomId, err: error?.message }, '[RAG] Job failed');
      }
    }
  }
}

export const ragQueue = new InMemoryRagQueue(QUEUE_CONCURRENCY);

// Map<`${roomId}:${fileId}`, NodeJS.Timeout>
const fileDebounceTimers = new Map();

function sanitizeShortError(error) {
  const msg = String(error?.message || 'Indexing failed');
  return msg.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 280);
}

function emitRagStatus(roomId, doc) {
  const io = getIO();
  if (!io) return;
  io.to(getRoomChannel(roomId)).emit('rag:status', {
    roomId,
    status: doc.status,
    mode: getEmbeddingMode(),
    filesIndexed: doc.filesIndexed ?? 0,
    chunksIndexed: doc.chunksIndexed ?? 0,
    lastIndexedAt: doc.lastIndexedAt ?? null,
    lastError: doc.lastError ?? null,
    embeddingModel: doc.embeddingModel ?? '',
  });
}

async function setRagStatus(roomId, updates) {
  const doc = await RagIndex.findOneAndUpdate(
    { roomId },
    { $set: updates },
    { upsert: true, returnDocument: 'after', lean: true }
  );
  emitRagStatus(roomId, doc);
  return doc;
}

async function embedChunksInBatches(file, chunks, embedder) {
  if (chunks.length === 0 || !embedder) return null;
  const texts = chunks.map((c) =>
    formatChunkForEmbedding({
      path: file.path,
      language: file.language,
      symbol: c.symbol,
      text: c.text,
    })
  );

  try {
    const vectors = [];
    for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
      const batch = texts.slice(i, i + EMBED_BATCH_SIZE);
      const batchVectors = await embedder.embedBatch(batch, { type: 'document' });
      vectors.push(...batchVectors);
    }
    return vectors;
  } catch (error) {
    logger.warn(
      { path: file.path, model: embedder.modelName, err: error?.message },
      '[RAG] Embedding failed; storing chunks for keyword-only search'
    );
    return null;
  }
}

async function refreshRoomCounts(roomId, usedModel = null) {
  const embedder = getEmbedder();
  const [filesCount, chunksCount] = await Promise.all([
    File.countDocuments({ roomId, type: 'file' }),
    chunkStore.countByRoom(roomId).catch(() => 0),
  ]);
  return setRagStatus(roomId, {
    status: 'idle',
    filesIndexed: filesCount,
    chunksIndexed: chunksCount,
    lastIndexedAt: new Date(),
    lastError: null,
    embeddingModel: usedModel ?? (embedder ? embedder.modelName : ''),
    needsFullReindex: false,
  });
}

/**
 * Incrementally indexes a single file in MongoDB (embeds only new chunk hashes when configured).
 * @param {string} roomId
 * @param {string} fileId
 * @returns {Promise<{ embedded: number, skipped: number }>}
 */
export async function indexFile(roomId, fileId) {
  const fileIdStr = String(fileId);
  const embedder = getEmbedder();
  const activeModel = embedder ? embedder.modelName : '';

  try {
    const file = await File.findOne({ _id: fileIdStr, roomId }).lean();
    if (!file || file.type !== 'file') {
      await chunkStore.deleteByFile(roomId, fileIdStr).catch(() => {});
      await refreshRoomCounts(roomId);
      return { embedded: 0, skipped: 0 };
    }

    const chunks = chunkFile({
      path: file.path,
      language: file.language,
      content: file.content || '',
    });

    if (chunks.length === 0) {
      await chunkStore.deleteByFile(roomId, fileIdStr).catch(() => {});
      await refreshRoomCounts(roomId);
      return { embedded: 0, skipped: 0 };
    }

    const existingHashes = await chunkStore.getFileHashes(roomId, fileIdStr, activeModel);
    const currentHashes = new Set(chunks.map((c) => c.hash));

    const newChunks = chunks.filter((c) => !existingHashes.has(c.hash));
    const staleHashes = [...(await chunkStore.getFileHashes(roomId, fileIdStr))].filter(
      (h) => !currentHashes.has(h)
    );
    const skipped = chunks.length - newChunks.length;

    let usedModel = '';
    if (newChunks.length > 0) {
      const vectors = await embedChunksInBatches(file, newChunks, embedder);
      usedModel = vectors ? activeModel : '';
      await chunkStore.upsertChunks(
        roomId,
        fileIdStr,
        file.path,
        file.language,
        newChunks,
        vectors,
        usedModel
      );
    } else if (activeModel) {
      usedModel = activeModel;
    }

    if (staleHashes.length > 0) {
      await chunkStore.deleteFileHashes(roomId, fileIdStr, staleHashes);
    }

    if (env.NODE_ENV !== 'production') {
      logger.info(
        {
          roomId,
          path: file.path,
          mode: getEmbeddingMode(),
          indexed: newChunks.length,
          skipped,
          removed: staleHashes.length,
        },
        '[RAG] Indexed file'
      );
    }

    await refreshRoomCounts(roomId, usedModel);
    return { embedded: newChunks.length, skipped };
  } catch (error) {
    await setRagStatus(roomId, {
      status: 'error',
      lastError: sanitizeShortError(error),
      embeddingModel: activeModel,
    });
    throw error;
  }
}

/**
 * Indexes all files in a room. When force=true, clears the room's chunks first.
 * @param {string} roomId
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<object>}
 */
export async function indexRoom(roomId, { force = false } = {}) {
  const embedder = getEmbedder();
  const activeModel = embedder ? embedder.modelName : '';

  await setRagStatus(roomId, {
    status: 'indexing',
    lastError: null,
    embeddingModel: activeModel,
  });

  try {
    if (force) {
      await chunkStore.deleteByRoom(roomId);
    } else if (activeModel) {
      await chunkStore.clearEmbeddingsForOtherModels(roomId, activeModel);
    }

    const files = await File.find({ roomId, type: 'file' }).lean();
    let totalIndexed = 0;
    let totalSkipped = 0;
    let anyEmbedded = false;

    for (const file of files) {
      const fileIdStr = file._id.toString();
      const chunks = chunkFile({
        path: file.path,
        language: file.language,
        content: file.content || '',
      });

      if (chunks.length === 0) {
        if (!force) {
          await chunkStore.deleteByFile(roomId, fileIdStr).catch(() => {});
        }
        continue;
      }

      const existingHashes = force
        ? new Set()
        : await chunkStore.getFileHashes(roomId, fileIdStr, activeModel);
      const currentHashes = new Set(chunks.map((c) => c.hash));
      const newChunks = chunks.filter((c) => !existingHashes.has(c.hash));
      const staleHashes = force
        ? []
        : [...(await chunkStore.getFileHashes(roomId, fileIdStr))].filter(
            (h) => !currentHashes.has(h)
          );

      if (newChunks.length > 0) {
        const vectors = await embedChunksInBatches(file, newChunks, embedder);
        const usedModel = vectors ? activeModel : '';
        if (vectors) anyEmbedded = true;
        await chunkStore.upsertChunks(
          roomId,
          fileIdStr,
          file.path,
          file.language,
          newChunks,
          vectors,
          usedModel
        );
      } else if (activeModel) {
        anyEmbedded = true;
      }

      if (staleHashes.length > 0) {
        await chunkStore.deleteFileHashes(roomId, fileIdStr, staleHashes);
      }

      totalIndexed += newChunks.length;
      totalSkipped += chunks.length - newChunks.length;
    }

    if (env.NODE_ENV !== 'production') {
      logger.info(
        {
          roomId,
          mode: getEmbeddingMode(),
          files: files.length,
          indexed: totalIndexed,
          skipped: totalSkipped,
        },
        '[RAG] Room indexed'
      );
    }

    return await refreshRoomCounts(roomId, anyEmbedded ? activeModel : '');
  } catch (error) {
    await setRagStatus(roomId, {
      status: 'error',
      lastError: sanitizeShortError(error),
      embeddingModel: activeModel,
    });
    throw error;
  }
}

/**
 * Schedules a debounced incremental re-index for a single file (triggered after Yjs flush).
 * @param {string} roomId
 * @param {string} fileId
 */
export function scheduleIndexFile(roomId, fileId) {
  const key = `${roomId}:${fileId}`;
  const existing = fileDebounceTimers.get(key);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    fileDebounceTimers.delete(key);
    ragQueue.enqueue({ kind: 'file', roomId, fileId: String(fileId) });
  }, env.RAG_INDEX_DEBOUNCE_MS);

  fileDebounceTimers.set(key, timer);
}

/**
 * Enqueues a background room index if the room has files and has never been indexed (or needs re-index).
 * @param {string} roomId
 */
export async function ensureRoomIndexed(roomId) {
  try {
    const embedder = getEmbedder();
    const activeModel = embedder ? embedder.modelName : '';
    const existing = await RagIndex.findOne({ roomId }).lean();
    const modelChanged = Boolean(activeModel && existing && existing.embeddingModel !== activeModel);

    if (existing && !existing.needsFullReindex && !modelChanged) return;

    const fileCount = await File.countDocuments({ roomId, type: 'file' });
    if (fileCount === 0) return;

    ragQueue.enqueue({
      kind: 'room',
      roomId,
      force: Boolean(existing?.needsFullReindex),
    });
  } catch {
    // Non-fatal background trigger
  }
}

/**
 * Updates chunk filePath/language metadata when files or folders are renamed/moved.
 * @param {string} roomId
 * @param {Array<{ _id: string, path: string, language?: string }>} updatedFiles
 */
export async function handleFilesRenamedOrMoved(roomId, updatedFiles) {
  try {
    for (const file of updatedFiles) {
      await chunkStore.updateFileMetadata(
        roomId,
        file._id.toString(),
        file.path,
        file.language
      );
    }
  } catch (error) {
    if (env.NODE_ENV !== 'production') {
      logger.warn({ err: error?.message }, '[RAG] Failed to update file metadata');
    }
  }
}

/**
 * Deletes chunks for deleted files (or files inside a deleted folder) and updates counts.
 * @param {string} roomId
 * @param {string[]} deletedFileIds
 */
export async function handleFilesDeleted(roomId, deletedFileIds) {
  try {
    for (const fId of deletedFileIds) {
      const key = `${roomId}:${fId}`;
      const timer = fileDebounceTimers.get(key);
      if (timer) {
        clearTimeout(timer);
        fileDebounceTimers.delete(key);
      }
      await chunkStore.deleteByFile(roomId, fId);
    }
    await refreshRoomCounts(roomId);
  } catch (error) {
    if (env.NODE_ENV !== 'production') {
      logger.warn({ err: error?.message }, '[RAG] Failed to delete file chunks');
    }
  }
}

/**
 * Deletes all chunks and RagIndex metadata for a deleted room.
 * @param {string} roomId
 */
export async function handleRoomDeleted(roomId) {
  for (const [key, timer] of fileDebounceTimers.entries()) {
    if (key.startsWith(`${roomId}:`)) {
      clearTimeout(timer);
      fileDebounceTimers.delete(key);
    }
  }

  await Promise.all([
    chunkStore.deleteByRoom(roomId).catch(() => {}),
    RagIndex.deleteOne({ roomId }).catch(() => {}),
  ]);
}

/**
 * Resets any "indexing" statuses left over from an unexpected server restart back to "idle".
 * @returns {Promise<void>}
 */
export async function markStaleRagIndexesAsIdle() {
  await RagIndex.updateMany({ status: 'indexing' }, { $set: { status: 'idle' } });
}

/**
 * Returns the persisted RagIndex status for a room.
 * @param {string} roomId
 * @returns {Promise<object>}
 */
export async function getIndexStatus(roomId) {
  const embedder = getEmbedder();
  const mode = getEmbeddingMode();
  const doc = await RagIndex.findOne({ roomId }).lean();
  if (!doc) {
    return {
      roomId,
      status: 'idle',
      mode,
      filesIndexed: 0,
      chunksIndexed: 0,
      lastIndexedAt: null,
      lastError: null,
      embeddingModel: embedder ? embedder.modelName : '',
    };
  }
  return {
    roomId: doc.roomId,
    status: doc.status,
    mode,
    filesIndexed: doc.filesIndexed,
    chunksIndexed: doc.chunksIndexed,
    lastIndexedAt: doc.lastIndexedAt,
    lastError: doc.lastError,
    embeddingModel: doc.embeddingModel || (embedder ? embedder.modelName : ''),
  };
}

