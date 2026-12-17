import { AIMessage } from '../../models/AIMessage.js';
import { File } from '../../models/File.js';
import { Run } from '../../models/Run.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import * as debugService from '../debug/debug.service.js';
import { retrieve } from '../rag/retriever.js';
import * as docManager from '../yjs/docManager.js';

function addLineNumbers(lines, startLine = 1) {
  return lines.map((line, i) => `${startLine + i}: ${line}`).join('\n');
}

/**
 * Builds the grounded LLM message list and context metadata for a single AI request.
 * Always flushes live Yjs state and reads file contents from MongoDB (never trusts client code).
 *
 * @param {{
 *   room: import('mongoose').Document,
 *   userId: string,
 *   conversationId: string,
 *   question: string,
 *   currentFileId?: string|null,
 *   selection?: { startLine: number, endLine: number }|null,
 *   includeLastRun?: boolean
 * }} params
 * @returns {Promise<{
 *   messages: Array<{ role: string, content: string }>,
 *   ragUnavailable: boolean,
 *   filesByPath: Map<string, object>
 * }>}
 */
export async function buildAIContext({
  room,
  userId,
  conversationId,
  question,
  currentFileId,
  selection,
  includeLastRun = true,
  includeDebugState = null,
}) {
  const roomId = room.roomId;
  await docManager.flushRoomIfLoaded(roomId);

  const allItems = await File.find({ roomId })
    .select('_id name path type language content')
    .sort({ path: 1 })
    .lean();

  const fileItems = allItems.filter((f) => f.type === 'file');
  const filesByPath = new Map(fileItems.map((f) => [f.path, f]));
  const currentFile = currentFileId
    ? fileItems.find((f) => f._id.toString() === String(currentFileId))
    : null;

  // 1. Project overview (paths only)
  const treeLines = allItems.map((item) =>
    item.type === 'folder' ? `${item.path}/` : `${item.path} (${item.language})`
  );
  const overviewBlock = `<project_tree defaultLanguage="${room.language || 'javascript'}">\n${treeLines.join('\n') || '(empty project)'}\n</project_tree>`;

  // 2. Current file (full if <= 300 lines, else 150-line window around selection)
  let currentFileBlock = '';
  let selectedText = '';
  let selectionBlock = '';

  if (currentFile) {
    const lines = (currentFile.content || '').split(/\r?\n/);
    const total = lines.length;
    let sliceStart = 1;
    let sliceEnd = total;

    if (total > 300) {
      const anchor = selection?.startLine || 1;
      sliceStart = Math.max(1, anchor - 75);
      sliceEnd = Math.min(total, sliceStart + 149);
      sliceStart = Math.max(1, sliceEnd - 149);
    }

    const numbered = addLineNumbers(lines.slice(sliceStart - 1, sliceEnd), sliceStart);
    currentFileBlock = `<file path="${currentFile.path}" language="${currentFile.language}" lines="${sliceStart}-${sliceEnd}" totalLines="${total}">\n${numbered}\n</file>`;

    // 3. Selection read strictly from DB lines
    if (
      selection &&
      Number.isInteger(selection.startLine) &&
      Number.isInteger(selection.endLine) &&
      selection.startLine >= 1 &&
      selection.endLine >= selection.startLine &&
      selection.startLine <= total
    ) {
      const clampedEnd = Math.min(total, selection.endLine);
      const selLines = lines.slice(selection.startLine - 1, clampedEnd);
      selectedText = selLines.join('\n');
      selectionBlock = `<selection path="${currentFile.path}" lines="${selection.startLine}-${clampedEnd}">\n${addLineNumbers(selLines, selection.startLine)}\n</selection>`;
    }
  }

  // 4. Last run of this user in this room
  let lastRunBlock = '';
  let lastErrorText = '';
  if (includeLastRun) {
    const lastRun = await Run.findOne({ roomId, userId }).sort({ createdAt: -1 }).lean();
    if (lastRun) {
      const stderr = (lastRun.stderr || '').slice(0, 1500);
      const compileOutput = (lastRun.compileOutput || '').slice(0, 1500);
      const stdoutTail = (lastRun.stdout || '').slice(-800);
      lastErrorText = stderr || compileOutput || '';
      lastRunBlock = `<last_run entryFile="${lastRun.entryFile}" status="${lastRun.status}" exitCode="${lastRun.exitCode ?? ''}">\n${compileOutput ? `compileOutput:\n${compileOutput}\n` : ''}${stderr ? `stderr:\n${stderr}\n` : ''}${stdoutTail ? `stdout (tail):\n${stdoutTail}\n` : ''}</last_run>`;
    }
  }

  let debugStateBlock = '';
  if (includeDebugState?.sessionId) {
    const dbg = debugService.getStepContextForAI(
      roomId,
      includeDebugState.sessionId,
      includeDebugState.step ?? 0
    );
    if (dbg) {
      debugStateBlock = `<debug_state file="${dbg.filePath}" line="${dbg.line}" step="${dbg.stepNumber}/${dbg.totalSteps}" status="${dbg.status}" fn="${dbg.functionName}">\ncallStack: ${JSON.stringify(dbg.callStack)}\nglobals: ${JSON.stringify(dbg.globals)}\n${dbg.stdoutTail ? `stdout:\n${dbg.stdoutTail}\n` : ''}${dbg.stderrTail ? `stderr:\n${dbg.stderrTail}\n` : ''}</debug_state>`;
    }
  }

  // 5. Retrieved chunks via RAG (graceful fallback if retrieval fails)
  let ragUnavailable = false;
  let retrievedBlocks = [];
  try {
    const { chunks } = await retrieve(roomId, question, {
      currentFile: currentFile?.path,
      selectedText,
      lastError: lastErrorText,
    });
    retrievedBlocks = chunks.map(
      (c) =>
        `<chunk path="${c.filePath}" lines="${c.startLine}-${c.endLine}"${c.symbol ? ` symbol="${c.symbol}"` : ''}>\n${c.text}\n</chunk>`
    );
  } catch (error) {
    ragUnavailable = true;
    logger.warn({ roomId, err: error?.message || '503' }, '[AI] RAG retrieval unavailable');
  }

  // 6. Conversation history (last AI_MAX_HISTORY_TURNS user+assistant pairs, excluding current streaming/user msg)
  const historyDocs = await AIMessage.find({
    conversationId,
    roomId,
    userId,
    status: { $in: ['complete', 'stopped'] },
  })
    .sort({ createdAt: -1 })
    .limit(env.AI_MAX_HISTORY_TURNS * 2)
    .select('role content')
    .lean();

  const historyMessages = historyDocs
    .reverse()
    .filter((m) => m.content && m.content.trim().length > 0)
    .map((m) => ({ role: m.role, content: m.content }));

  // Budget enforcement: never drop currentFileBlock or selectionBlock; trim retrieved chunks then history
  const maxChars = env.AI_MAX_CONTEXT_CHARS;
  const fixedPrefix = [overviewBlock, currentFileBlock, selectionBlock, lastRunBlock, debugStateBlock]
    .filter(Boolean)
    .join('\n\n');

  const questionChars = question.length + 100;
  let remainingBudget = Math.max(0, maxChars - fixedPrefix.length - questionChars);

  // Allocate retrieved chunks within remaining budget
  const keptChunks = [];
  for (const block of retrievedBlocks) {
    if (block.length + 2 <= remainingBudget) {
      keptChunks.push(block);
      remainingBudget -= block.length + 2;
    }
  }

  // Allocate history turns (newest first) within whatever budget remains
  const keptHistory = [];
  for (let i = historyMessages.length - 1; i >= 0; i--) {
    const msg = historyMessages[i];
    if (msg.content.length <= remainingBudget) {
      keptHistory.unshift(msg);
      remainingBudget -= msg.content.length;
    } else {
      break;
    }
  }

  const retrievedSection = keptChunks.length
    ? `<retrieved_chunks>\n${keptChunks.join('\n')}\n</retrieved_chunks>`
    : '';

  const contextParts = [
    overviewBlock,
    currentFileBlock,
    selectionBlock,
    lastRunBlock,
    debugStateBlock,
    retrievedSection,
  ].filter(Boolean);

  const userTurnContent = `${contextParts.join('\n\n')}\n\nUser request:\n${question}`;

  return {
    messages: [...keptHistory, { role: 'user', content: userTurnContent }],
    ragUnavailable,
    filesByPath,
  };
}
