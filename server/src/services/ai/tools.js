import crypto from 'node:crypto';
import { AIMessage } from '../../models/AIMessage.js';
import { File } from '../../models/File.js';
import { Run } from '../../models/Run.js';
import { retrieve } from '../rag/retriever.js';
import { logger } from '../../utils/logger.js';
import { getIO, getUserChannel } from '../socketServer.js';

const MAX_READ_FILE_CHARS = 12000;
const MAX_EDITS_PER_ANSWER = 5;

/**
 * Tool definitions exposed to the LLM provider (all scoped server-side to the active room).
 */
export const AI_TOOLS = [
  {
    name: 'read_file',
    description:
      'Reads a file from the current project room with 1-based line numbers. Use when you need to inspect a file not yet in context.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative file path in the room (e.g. src/auth.js)' },
        startLine: { type: 'integer', description: 'Optional 1-based start line' },
        endLine: { type: 'integer', description: 'Optional 1-based end line' },
      },
      required: ['path'],
    },
  },
  {
    name: 'search_code',
    description:
      'Semantically searches the current project room codebase for relevant functions, symbols, or logic.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query describing what you are looking for' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_last_run',
    description:
      'Returns the user most recent code execution output (status, stdout, stderr, compileOutput) in this room.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'propose_edit',
    description:
      'Proposes a code edit to an existing file (or creates a new file when createFile=true with startLine=0 and endLine=0). Does NOT modify files directly; the user must click Apply.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Target file path in the room' },
        startLine: { type: 'integer', description: '1-based inclusive start line (0 for new file)' },
        endLine: { type: 'integer', description: '1-based inclusive end line (0 for new file)' },
        newText: { type: 'string', description: 'Replacement text (or full content for new file)' },
        description: { type: 'string', description: 'Short explanation of the proposed change' },
        createFile: { type: 'boolean', description: 'Set true only when proposing a brand new file' },
      },
      required: ['path', 'startLine', 'endLine', 'newText', 'description'],
    },
  },
];

function formatNumberedLines(lines, offsetStart = 1) {
  return lines.map((line, i) => `${offsetStart + i}: ${line}`).join('\n');
}

/**
 * Executes a single AI tool call strictly scoped to roomId and userId from the server session.
 * Logs tool name only (never file contents).
 *
 * @param {{
 *   roomId: string,
 *   userId: string,
 *   assistantMessageId: string,
 *   toolCall: { id: string, name: string, arguments: object },
 *   proposedEdits: Array<object>
 * }} params
 * @returns {Promise<object>}
 */
export async function executeToolCall({
  roomId,
  userId,
  assistantMessageId,
  toolCall,
  proposedEdits,
}) {
  const { name, arguments: args = {} } = toolCall;
  logger.info({ roomId, tool: name }, '[AI] Tool called');

  if (name === 'read_file') {
    const filePath = typeof args.path === 'string' ? args.path.trim() : '';
    if (!filePath) return { error: 'path is required' };

    const file = await File.findOne({ roomId, path: filePath, type: 'file' }).lean();
    if (!file) {
      return { error: `File "${filePath}" does not exist in this room` };
    }

    const lines = (file.content || '').split(/\r?\n/);
    const start = Math.max(1, Number.isInteger(args.startLine) ? args.startLine : 1);
    const end = Math.min(
      lines.length,
      Number.isInteger(args.endLine) && args.endLine >= start ? args.endLine : lines.length
    );

    const slice = lines.slice(start - 1, end);
    let text = formatNumberedLines(slice, start);
    let truncated = false;
    if (text.length > MAX_READ_FILE_CHARS) {
      text = text.slice(0, MAX_READ_FILE_CHARS);
      truncated = true;
    }

    return {
      path: file.path,
      language: file.language,
      startLine: start,
      endLine: end,
      totalLines: lines.length,
      truncated,
      content: text,
    };
  }

  if (name === 'search_code') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) return { error: 'query is required' };

    try {
      const { chunks } = await retrieve(roomId, query, { topK: 6 });
      return {
        chunks: chunks.map((c) => ({
          filePath: c.filePath,
          startLine: c.startLine,
          endLine: c.endLine,
          symbol: c.symbol,
          text: c.text,
        })),
      };
    } catch {
      return { error: 'AI index unavailable' };
    }
  }

  if (name === 'get_last_run') {
    const lastRun = await Run.findOne({ roomId, userId }).sort({ createdAt: -1 }).lean();
    if (!lastRun) {
      return { message: 'No execution runs found for you in this room yet.' };
    }
    return {
      entryFile: lastRun.entryFile,
      language: lastRun.language,
      status: lastRun.status,
      exitCode: lastRun.exitCode,
      stdout: (lastRun.stdout || '').slice(-1500),
      stderr: (lastRun.stderr || '').slice(0, 2000),
      compileOutput: (lastRun.compileOutput || '').slice(0, 2000),
    };
  }

  if (name === 'propose_edit') {
    if (proposedEdits.length >= MAX_EDITS_PER_ANSWER) {
      return { error: `Maximum of ${MAX_EDITS_PER_ANSWER} edit proposals per answer reached` };
    }

    const filePath = typeof args.path === 'string' ? args.path.trim() : '';
    const newText = typeof args.newText === 'string' ? args.newText : '';
    const description = typeof args.description === 'string' ? args.description.trim().slice(0, 300) : '';
    const startLine = Number.isInteger(args.startLine) ? args.startLine : -1;
    const endLine = Number.isInteger(args.endLine) ? args.endLine : -1;
    const createFile = Boolean(args.createFile) || (startLine === 0 && endLine === 0);

    if (!filePath) return { error: 'path is required' };

    if (createFile) {
      const existing = await File.findOne({ roomId, path: filePath }).lean();
      if (existing) {
        return { error: `File "${filePath}" already exists. Use startLine >= 1 to edit it.` };
      }

      const edit = {
        editId: crypto.randomUUID(),
        filePath,
        fileId: null,
        startLine: 0,
        endLine: 0,
        originalText: '',
        newText,
        description: description || `Create ${filePath}`,
        createFile: true,
        status: 'proposed',
      };

      proposedEdits.push(edit);
      await AIMessage.updateOne(
        { _id: assistantMessageId },
        { $push: { edits: edit } }
      );

      const io = getIO();
      if (io) {
        io.to(getUserChannel(userId)).emit('ai:edit', {
          messageId: assistantMessageId.toString(),
          edit,
        });
      }

      return { ok: true, editId: edit.editId };
    }

    const file = await File.findOne({ roomId, path: filePath, type: 'file' }).lean();
    if (!file) {
      return { error: `File "${filePath}" does not exist in this room` };
    }

    const lines = (file.content || '').split(/\r?\n/);
    if (startLine < 1 || endLine < startLine || endLine > Math.max(1, lines.length)) {
      return {
        error: `Invalid line range ${startLine}-${endLine} for ${filePath} (${lines.length} lines)`,
      };
    }

    const originalText = lines.slice(startLine - 1, endLine).join('\n');
    const edit = {
      editId: crypto.randomUUID(),
      filePath: file.path,
      fileId: file._id.toString(),
      startLine,
      endLine,
      originalText,
      newText,
      description: description || `Update ${file.path} lines ${startLine}-${endLine}`,
      createFile: false,
      status: 'proposed',
    };

    proposedEdits.push(edit);
    await AIMessage.updateOne(
      { _id: assistantMessageId },
      { $push: { edits: edit } }
    );

    const io = getIO();
    if (io) {
      io.to(getUserChannel(userId)).emit('ai:edit', {
        messageId: assistantMessageId.toString(),
        edit,
      });
    }

    return { ok: true, editId: edit.editId };
  }

  return { error: `Unknown tool "${name}"` };
}
