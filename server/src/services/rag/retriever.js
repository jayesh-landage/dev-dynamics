import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import * as chunkStore from './chunkStore.js';
import { getEmbedder } from './embedder/index.js';

const MAX_CONTEXT_TOKENS = 6000;
const CHARS_PER_TOKEN = 4;
const RRF_K = 60;

/**
 * Combines keyword and vector search candidates using Reciprocal Rank Fusion (RRF).
 * RRF is rank-based (`1 / (60 + rank)`), so it stays well-calibrated regardless of
 * differences between MongoDB $textScore and cosine similarity scales.
 * @param {Array<object>} keywordCandidates
 * @param {Array<object>} vectorCandidates
 * @returns {Array<object>}
 */
export function fuseHybridResults(keywordCandidates, vectorCandidates) {
  const byKey = new Map();

  const addList = (list) => {
    list.forEach((item, idx) => {
      const key = `${item.fileId || item.filePath}:${item.startLine}:${item.endLine}:${item.hash || ''}`;
      const rrfContribution = 1 / (RRF_K + idx + 1);
      const existing = byKey.get(key);
      if (existing) {
        existing.rrfScore += rrfContribution;
      } else {
        byKey.set(key, { item, rrfScore: rrfContribution });
      }
    });
  };

  addList(vectorCandidates);
  addList(keywordCandidates);

  const entries = [...byKey.values()];
  if (entries.length === 0) return [];
  const maxRrf = Math.max(...entries.map((e) => e.rrfScore), 1e-6);

  return entries
    .map(({ item, rrfScore }) => ({
      ...item,
      score: Number((rrfScore / maxRrf).toFixed(4)),
    }))
    .sort((a, b) => b.score - a.score);
}

function buildSearchQuery(query, selectedText, lastError) {
  const parts = [query.trim()];
  if (selectedText && selectedText.trim()) {
    parts.push(`Selected code:\n${selectedText.trim().slice(0, 400)}`);
  }
  if (lastError && lastError.trim()) {
    parts.push(`Error:\n${lastError.trim().slice(0, 300)}`);
  }
  return parts.join('\n\n').slice(0, 1200);
}

function extractKeywords(text) {
  const matches = text.match(/[A-Za-z_][A-Za-z0-9_./-]{2,}/g) || [];
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'where', 'what', 'how',
    'does', 'are', 'was', 'were', 'have', 'has', 'can', 'could', 'should',
  ]);
  const tokens = [];
  for (const m of matches) {
    const lower = m.toLowerCase();
    if (!stopWords.has(lower) && !tokens.includes(lower)) {
      tokens.push(lower);
    }
  }
  return tokens.slice(0, 15);
}

/**
 * Light lexical boost: rewards candidates whose path, symbol, or text match query identifiers.
 * Keeps boost small (+0.04 per hit, max +0.16) so semantic similarity remains primary.
 */
function applyKeywordBoost(candidates, keywords) {
  if (!keywords.length) return candidates;
  return candidates.map((c) => {
    const haystack = `${c.filePath}\n${c.symbol || ''}\n${c.text}`.toLowerCase();
    let hits = 0;
    for (const kw of keywords) {
      if (haystack.includes(kw)) hits += 1;
    }
    const boost = Math.min(0.16, hits * 0.04);
    return { ...c, score: Number((c.score + boost).toFixed(4)) };
  });
}

function mergeAdjacentChunks(chunks) {
  const byFile = new Map();
  for (const c of chunks) {
    if (!byFile.has(c.filePath)) byFile.set(c.filePath, []);
    byFile.get(c.filePath).push(c);
  }

  const merged = [];
  for (const [, list] of byFile.entries()) {
    list.sort((a, b) => a.startLine - b.startLine);
    let current = { ...list[0] };

    for (let i = 1; i < list.length; i++) {
      const next = list[i];
      // Merge when overlapping or directly adjacent
      if (next.startLine <= current.endLine + 1) {
        const currentLines = current.text.split('\n');
        const nextLines = next.text.split('\n');
        const overlapCount = Math.max(0, current.endLine - next.startLine + 1);
        const combinedText =
          overlapCount >= nextLines.length
            ? current.text
            : [...currentLines, ...nextLines.slice(overlapCount)].join('\n');

        current = {
          ...current,
          endLine: Math.max(current.endLine, next.endLine),
          text: combinedText,
          symbol: current.symbol || next.symbol,
          score: Math.max(current.score, next.score),
        };
      } else {
        merged.push(current);
        current = { ...next };
      }
    }
    merged.push(current);
  }

  return merged;
}

/**
 * MMR-style file diversity re-ranking so results are not dominated by a single file.
 */
function selectDiverseChunks(chunks, topK) {
  const remaining = [...chunks].sort((a, b) => b.score - a.score);
  const selected = [];
  const fileCounts = new Map();

  while (remaining.length > 0 && selected.length < topK) {
    let bestIdx = 0;
    let bestEffective = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const count = fileCounts.get(cand.filePath) || 0;
      const diversityPenalty = count * 0.08;
      const effective = cand.score - diversityPenalty;
      if (effective > bestEffective) {
        bestEffective = effective;
        bestIdx = i;
      }
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    selected.push(chosen);
    fileCounts.set(chosen.filePath, (fileCounts.get(chosen.filePath) || 0) + 1);
  }

  return selected;
}

function enforceTokenBudget(chunks, maxTokens = MAX_CONTEXT_TOKENS) {
  const estimateTokens = (text) => Math.ceil((text || '').length / CHARS_PER_TOKEN);
  const kept = [...chunks].sort((a, b) => b.score - a.score);

  let totalTokens = kept.reduce((sum, c) => sum + estimateTokens(c.text), 0);
  while (totalTokens > maxTokens && kept.length > 1) {
    const dropped = kept.pop();
    totalTokens -= estimateTokens(dropped.text);
  }

  return kept;
}

/**
 * Retrieves relevant code chunks for a room query using MongoDB keyword search (and
 * optional hybrid RRF fusion with vector similarity when an embedding provider is active),
 * keyword boosting, adjacent chunk merging, diversity re-ranking, and a 6000-token budget.
 *
 * @param {string} roomId
 * @param {string} query
 * @param {{ topK?: number, currentFile?: string, selectedText?: string, lastError?: string }} [options]
 * @returns {Promise<{ chunks: Array<{ filePath: string, startLine: number, endLine: number, symbol: string|null, text: string, score: number }>, usedQuery: string, mode: 'keyword' | 'hybrid' }>}
 */
export async function retrieve(roomId, query, options = {}) {
  const topK = options.topK || env.RAG_TOP_K;
  const usedQuery = buildSearchQuery(query, options.selectedText, options.lastError);

  const count = await chunkStore.countByRoom(roomId);
  if (count === 0) {
    return { chunks: [], usedQuery, mode: 'keyword' };
  }

  const candidateLimit = topK * 3;
  const keywordCandidates = await chunkStore.keywordSearch(roomId, usedQuery, {
    topK: candidateLimit,
  });

  let rawCandidates = keywordCandidates;
  let mode = 'keyword';
  let queryVector = null;

  const embedder = getEmbedder();
  if (embedder && (await chunkStore.hasEmbeddings(roomId))) {
    try {
      [queryVector] = await embedder.embedBatch([usedQuery], { type: 'query' });
      const vectorCandidates = await chunkStore.vectorSearch(roomId, queryVector, {
        topK: candidateLimit,
      });
      if (vectorCandidates.length > 0) {
        rawCandidates = fuseHybridResults(keywordCandidates, vectorCandidates);
        mode = 'hybrid';
      }
    } catch (error) {
      logger.warn(
        { roomId, err: error?.message },
        '[RAG] Embedding query failed; falling back to keyword search'
      );
      queryVector = null;
    }
  }

  if (rawCandidates.length === 0) {
    return { chunks: [], usedQuery, mode };
  }

  const keywords = extractKeywords(query);
  const boosted = applyKeywordBoost(rawCandidates, keywords);
  const merged = mergeAdjacentChunks(boosted);
  let selected = selectDiverseChunks(merged, topK);

  if (options.currentFile && !selected.some((c) => c.filePath === options.currentFile)) {
    let currentFileHits = [];
    if (queryVector) {
      currentFileHits = await chunkStore.vectorSearch(roomId, queryVector, {
        topK: 1,
        filePath: options.currentFile,
      });
    }
    if (currentFileHits.length === 0) {
      currentFileHits = await chunkStore.keywordSearch(roomId, usedQuery, {
        topK: 1,
        filePath: options.currentFile,
      });
    }
    if (currentFileHits.length > 0) {
      selected.push(currentFileHits[0]);
    }
  }

  const budgeted = enforceTokenBudget(selected, MAX_CONTEXT_TOKENS);

  return {
    chunks: budgeted.map((c) => ({
      filePath: c.filePath,
      startLine: c.startLine,
      endLine: c.endLine,
      symbol: c.symbol || null,
      text: c.text,
      score: Number(c.score.toFixed(4)),
    })),
    usedQuery,
    mode,
  };
}

