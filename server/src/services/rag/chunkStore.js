import { Chunk } from '../../models/Chunk.js';

const MAX_VECTOR_CHUNKS_PER_ROOM = 5000;

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function formatCandidate(doc, score) {
  return {
    fileId: doc.fileId,
    filePath: doc.filePath,
    language: doc.language,
    startLine: doc.startLine,
    endLine: doc.endLine,
    symbol: doc.symbol || null,
    text: doc.text,
    hash: doc.hash,
    score,
  };
}

/**
 * Upserts chunks for a file in MongoDB, optionally storing embeddings.
 * @param {string} roomId
 * @param {string} fileId
 * @param {string} filePath
 * @param {string} language
 * @param {Array<{ text: string, startLine: number, endLine: number, symbol?: string|null, hash: string }>} chunks
 * @param {number[][] | null} [vectors]
 * @param {string} [embeddingModel]
 */
export async function upsertChunks(
  roomId,
  fileId,
  filePath,
  language,
  chunks,
  vectors = null,
  embeddingModel = ''
) {
  if (!chunks.length) return;
  const fileIdStr = String(fileId);
  const now = new Date();

  const ops = chunks.map((chunk, i) => {
    const vector = Array.isArray(vectors?.[i]) ? vectors[i] : null;
    const setFields = {
      roomId,
      fileId: fileIdStr,
      filePath,
      language: language || 'plaintext',
      startLine: chunk.startLine,
      endLine: chunk.endLine,
      symbol: chunk.symbol || null,
      text: chunk.text,
      hash: chunk.hash,
      indexedAt: now,
      embeddingModel: vector ? embeddingModel : '',
    };
    const update = vector
      ? { $set: { ...setFields, embedding: vector } }
      : { $set: setFields, $unset: { embedding: 1 } };

    return {
      updateOne: {
        filter: { roomId, fileId: fileIdStr, hash: chunk.hash },
        update,
        upsert: true,
      },
    };
  });

  await Chunk.bulkWrite(ops, { ordered: false });
}

/**
 * Deletes all chunks belonging to a file in a room.
 */
export async function deleteByFile(roomId, fileId) {
  await Chunk.deleteMany({ roomId, fileId: String(fileId) });
}

/**
 * Deletes specific stale chunk hashes for a file in a room.
 */
export async function deleteFileHashes(roomId, fileId, hashes) {
  if (!hashes?.length) return;
  await Chunk.deleteMany({ roomId, fileId: String(fileId), hash: { $in: hashes } });
}

/**
 * Deletes all chunks for a room.
 */
export async function deleteByRoom(roomId) {
  await Chunk.deleteMany({ roomId });
}

/**
 * Updates filePath and language metadata on existing chunks after rename or move.
 */
export async function updateFileMetadata(roomId, fileId, filePath, language) {
  const $set = { filePath };
  if (language) $set.language = language;
  await Chunk.updateMany({ roomId, fileId: String(fileId) }, { $set });
}

/**
 * Returns the set of chunk hashes currently stored for a file (with optional model filter).
 * If activeModel is provided, only chunks already embedded with that model count as up-to-date.
 * @param {string} roomId
 * @param {string} fileId
 * @param {string} [activeModel]
 * @returns {Promise<Set<string>>}
 */
export async function getFileHashes(roomId, fileId, activeModel = '') {
  const filter = { roomId, fileId: String(fileId) };
  if (activeModel) {
    filter.embeddingModel = activeModel;
  }
  const docs = await Chunk.find(filter).select('hash').lean();
  return new Set(docs.map((d) => d.hash));
}

/**
 * Clears embeddings produced by other embedding models when the provider/model changes.
 */
export async function clearEmbeddingsForOtherModels(roomId, activeModel) {
  await Chunk.updateMany(
    { roomId, embeddingModel: { $ne: activeModel || '' } },
    { $unset: { embedding: 1 }, $set: { embeddingModel: '' } }
  );
}

/**
 * Counts stored chunks for a room.
 */
export async function countByRoom(roomId) {
  return Chunk.countDocuments({ roomId });
}

/**
 * Checks whether the room currently has any stored vector embeddings.
 */
export async function hasEmbeddings(roomId) {
  const found = await Chunk.exists({
    roomId,
    embedding: { $exists: true, $type: 'array' },
  });
  return Boolean(found);
}

/**
 * MongoDB $text search scoped strictly by roomId, with an identifier/path fallback when $text yields nothing.
 * @param {string} roomId
 * @param {string} query
 * @param {{ topK?: number, filePath?: string }} [options]
 */
export async function keywordSearch(roomId, query, { topK = 10, filePath } = {}) {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) return [];

  const baseFilter = { roomId };
  if (filePath) baseFilter.filePath = filePath;

  const textHits = await Chunk.find(
    { ...baseFilter, $text: { $search: cleanQuery } },
    { score: { $meta: 'textScore' } }
  )
    .sort({ score: { $meta: 'textScore' } })
    .limit(topK)
    .lean();

  if (textHits.length > 0) {
    const maxScore = Math.max(...textHits.map((d) => d.score || 1), 1);
    return textHits.map((doc) =>
      formatCandidate(doc, Number(((doc.score || 1) / maxScore).toFixed(4)))
    );
  }

  // Fallback: match identifier/path tokens when $text finds no stemmed hits (e.g. camelCase, file paths)
  const tokens = (cleanQuery.match(/[A-Za-z_][A-Za-z0-9_./-]{1,}/g) || [])
    .slice(0, 8)
    .map((t) => escapeRegex(t));

  if (tokens.length === 0) return [];

  const regex = new RegExp(tokens.join('|'), 'i');
  const fallbackDocs = await Chunk.find({
    ...baseFilter,
    $or: [{ filePath: regex }, { symbol: regex }, { text: regex }],
  })
    .limit(topK * 3)
    .lean();

  const lowerTokens = tokens.map((t) => t.toLowerCase());
  return fallbackDocs
    .map((doc) => {
      const hay = `${doc.filePath}\n${doc.symbol || ''}\n${doc.text}`.toLowerCase();
      let hits = 0;
      for (const tok of lowerTokens) {
        if (hay.includes(tok)) hits += 1;
      }
      const score = Math.min(0.9, 0.35 + hits * 0.12);
      return formatCandidate(doc, Number(score.toFixed(4)));
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * Loads up to 5000 chunk embeddings for a room and ranks by cosine similarity in Node.js.
 * Scoped strictly by roomId.
 * @param {string} roomId
 * @param {number[]} queryVector
 * @param {{ topK?: number, filePath?: string }} [options]
 */
export async function vectorSearch(roomId, queryVector, { topK = 10, filePath } = {}) {
  if (!Array.isArray(queryVector) || queryVector.length === 0) return [];

  const filter = {
    roomId,
    embedding: { $exists: true, $type: 'array' },
  };
  if (filePath) filter.filePath = filePath;

  const docs = await Chunk.find(filter)
    .select('+embedding')
    .limit(MAX_VECTOR_CHUNKS_PER_ROOM)
    .lean();

  if (docs.length === 0) return [];

  return docs
    .map((doc) => {
      const sim = Math.max(0, cosineSimilarity(queryVector, doc.embedding));
      return formatCandidate(doc, Number(sim.toFixed(4)));
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
