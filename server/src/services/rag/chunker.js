import crypto from 'node:crypto';
import { env } from '../../config/env.js';

const MAX_CHUNKS_PER_FILE = 200;
const SHORT_FILE_LINE_THRESHOLD = 80;

const SKIPPED_DIR_SEGMENTS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage']);
const LOCK_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'cargo.lock',
  'composer.lock',
  'gemfile.lock',
  'poetry.lock',
]);

const BOUNDARY_PATTERNS = [
  /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+(?:default\s+)?)?class\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/,
  /^\s*class\s+([A-Za-z_]\w*)\s*[:(]/,
  /^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/,
  /^\s*func\s+(?:\([^)]+\)\s*)?([A-Za-z_]\w*)\s*\(/,
  /^\s*(?:public|private|protected)?\s*(?:static\s+)?[\w<>[\]]+\s+([A-Za-z_]\w*)\s*\(/,
  /^\s*(?:public|private|protected)?\s*function\s+([A-Za-z_]\w*)\s*\(/,
];

/**
 * Checks whether a file path should be excluded from RAG indexing.
 * @param {string} filePath
 * @returns {boolean}
 */
export function isSkippedPath(filePath) {
  if (!filePath) return true;
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return true;

  for (const seg of segments.slice(0, -1)) {
    if (SKIPPED_DIR_SEGMENTS.has(seg)) return true;
  }

  const fileName = segments[segments.length - 1];
  if (SKIPPED_DIR_SEGMENTS.has(fileName) || LOCK_FILES.has(fileName)) {
    return true;
  }

  return false;
}

/**
 * Heuristic check for binary content (null bytes or excessive control characters).
 * @param {string} content
 * @returns {boolean}
 */
export function isBinaryContent(content) {
  if (content.includes('\u0000')) return true;
  const sampleLen = Math.min(content.length, 2000);
  let controlCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const code = content.charCodeAt(i);
    if (code < 9 || (code > 13 && code < 32)) {
      controlCount += 1;
    }
  }
  return sampleLen > 0 && controlCount / sampleLen > 0.1;
}

/**
 * Best-effort symbol extraction from the opening lines of a chunk.
 * @param {string[]} lines
 * @returns {string|null}
 */
function detectSymbol(lines) {
  const limit = Math.min(lines.length, 20);
  for (let i = 0; i < limit; i++) {
    const line = lines[i];
    for (const pattern of BOUNDARY_PATTERNS) {
      const match = line.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }
  }
  return null;
}

function isDeclarationLine(line) {
  return BOUNDARY_PATTERNS.some((pattern) => pattern.test(line));
}

function computeChunkHash(filePath, startLine, endLine, text) {
  return crypto
    .createHash('sha256')
    .update(`${filePath}\n${startLine}\n${endLine}\n${text}`)
    .digest('hex');
}

/**
 * Formats a chunk with file/language/symbol metadata for embedding.
 * @param {{ path: string, language?: string, symbol?: string|null, text: string }} params
 * @returns {string}
 */
export function formatChunkForEmbedding({ path, language = 'plaintext', symbol = null, text }) {
  const symbolLine = symbol ? `Symbol: ${symbol}\n` : '';
  return `File: ${path}\nLanguage: ${language}\n${symbolLine}\n${text}`;
}

/**
 * Splits a source file into overlapping, boundary-aware chunks for RAG indexing.
 * Line numbers are 1-based and inclusive.
 *
 * @param {{ path: string, language?: string, content: string }} file
 * @param {{ chunkLines?: number, overlapLines?: number, maxFileBytes?: number }} [options]
 * @returns {Array<{ text: string, startLine: number, endLine: number, symbol: string|null, hash: string }>}
 */
export function chunkFile(file, options = {}) {
  const filePath = file?.path || '';
  const content = file?.content || '';

  if (isSkippedPath(filePath)) return [];
  if (!content || content.trim().length === 0) return [];

  const maxFileBytes = options.maxFileBytes ?? env.RAG_MAX_FILE_BYTES;
  if (Buffer.byteLength(content, 'utf8') > maxFileBytes) return [];
  if (isBinaryContent(content)) return [];

  const chunkLines = Math.max(10, options.chunkLines ?? env.RAG_CHUNK_LINES);
  const overlapLines = Math.max(0, Math.min(chunkLines - 1, options.overlapLines ?? env.RAG_CHUNK_OVERLAP));

  const lines = content.split(/\r?\n/);
  const totalLines = lines.length;

  if (totalLines <= SHORT_FILE_LINE_THRESHOLD) {
    const text = lines.join('\n');
    const symbol = detectSymbol(lines);
    return [
      {
        text,
        startLine: 1,
        endLine: totalLines,
        symbol,
        hash: computeChunkHash(filePath, 1, totalLines, text),
      },
    ];
  }

  const chunks = [];
  let startIdx = 0;

  while (startIdx < totalLines && chunks.length < MAX_CHUNKS_PER_FILE) {
    let endIdx = Math.min(totalLines, startIdx + chunkLines);

    // Prefer cutting at a blank line or just before a top-level declaration
    if (endIdx < totalLines) {
      const lookbackFloor = Math.max(startIdx + Math.floor(chunkLines * 0.5), endIdx - 15);
      for (let i = endIdx - 1; i >= lookbackFloor; i--) {
        if (lines[i].trim() === '') {
          endIdx = i + 1;
          break;
        }
        if (i > startIdx + 2 && isDeclarationLine(lines[i])) {
          endIdx = i;
          break;
        }
      }
    }

    const slice = lines.slice(startIdx, endIdx);
    const text = slice.join('\n');
    if (text.trim().length > 0) {
      const startLine = startIdx + 1;
      const endLine = endIdx;
      const symbol = detectSymbol(slice);
      chunks.push({
        text,
        startLine,
        endLine,
        symbol,
        hash: computeChunkHash(filePath, startLine, endLine, text),
      });
    }

    if (endIdx >= totalLines) break;
    const nextStart = Math.max(startIdx + 1, endIdx - overlapLines);
    startIdx = nextStart;
  }

  return chunks;
}
