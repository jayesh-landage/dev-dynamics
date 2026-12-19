import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { AIConversation } from '../../models/AIConversation.js';
import { AIMessage } from '../../models/AIMessage.js';
import { ApiError } from '../../utils/ApiError.js';
import * as activityService from '../activity.service.js';
import * as chatService from '../chat.service.js';
import { getIO, getRoomChannel, getUserChannel } from '../socketServer.js';
import { buildAIContext } from './contextBuilder.js';
import { getLLMProvider } from './llm/index.js';
import { LLMError } from './llm/llm.interface.js';
import { buildSystemPrompt } from './prompts.js';
import { AI_TOOLS, executeToolCall } from './tools.js';

const TOKEN_BATCH_INTERVAL_MS = 40;
const MINUTE_WINDOW_MS = 60 * 1000;

// Map<`${roomId}:${userId}`, { messageId: string, abortController: AbortController }>
const activeGenerations = new Map();
// Map<userId, number[]>
const userMinuteTimestamps = new Map();

function checkAIRateLimits(userId) {
  const now = Date.now();
  const recent = (userMinuteTimestamps.get(userId) || []).filter(
    (ts) => now - ts < MINUTE_WINDOW_MS
  );
  if (recent.length >= env.AI_REQUESTS_PER_MINUTE) {
    userMinuteTimestamps.set(userId, recent);
    throw new ApiError(
      429,
      `AI rate limit reached (${env.AI_REQUESTS_PER_MINUTE} requests per minute). Please wait a moment.`
    );
  }
  recent.push(now);
  userMinuteTimestamps.set(userId, recent);
}

async function checkDailyAILimit(userId) {
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const count = await AIMessage.countDocuments({
    userId,
    role: 'user',
    createdAt: { $gte: dayStart },
  });
  if (count >= env.AI_REQUESTS_PER_DAY_PER_USER) {
    throw new ApiError(
      429,
      `Daily AI request limit (${env.AI_REQUESTS_PER_DAY_PER_USER}/day) reached.`
    );
  }
}

/**
 * Parses [path:startLine-endLine] citations from assistant text and validates against real room files.
 * @param {string} text
 * @param {Map<string, object>} filesByPath
 * @returns {Array<{ filePath: string, startLine: number, endLine: number, symbol: null }>}
 */
export function parseAndValidateCitations(text, filesByPath) {
  const regex = /\[([^[\]\s:]+):(\d+)(?:-(\d+))?\]/g;
  const seen = new Set();
  const citations = [];
  let match;

  while ((match = regex.exec(text)) !== null) {
    const filePath = match[1];
    const startLine = Number.parseInt(match[2], 10);
    const endLine = match[3] ? Number.parseInt(match[3], 10) : startLine;

    const file = filesByPath.get(filePath);
    if (!file) continue;

    const totalLines = (file.content || '').split(/\r?\n/).length;
    if (startLine < 1 || endLine < startLine || startLine > totalLines) continue;

    const clampedEnd = Math.min(totalLines, endLine);
    const key = `${filePath}:${startLine}-${clampedEnd}`;
    if (seen.has(key)) continue;
    seen.add(key);

    citations.push({
      filePath,
      startLine,
      endLine: clampedEnd,
      symbol: null,
    });
  }

  return citations;
}

function emitToUser(userId, event, payload) {
  const io = getIO();
  if (!io) return;
  io.to(getUserChannel(userId)).emit(event, payload);
}

/**
 * Validates and initiates an AI assistant request over Socket.IO.
 * Returns { conversationId, messageId } immediately after persistence, then streams asynchronously.
 */
export async function startAsk({
  room,
  user,
  conversationId,
  question,
  action = 'ask',
  currentFileId = null,
  selection = null,
  includeLastRun = true,
  includeDebugState = null,
}) {
  const roomId = room.roomId;
  const userId = user._id.toString();
  const activeKey = `${roomId}:${userId}`;

  if (activeGenerations.has(activeKey)) {
    throw new ApiError(429, 'An AI response is already generating for you in this room.');
  }

  checkAIRateLimits(userId);
  await checkDailyAILimit(userId);

  let conversation;
  if (conversationId) {
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new ApiError(400, 'Invalid conversation ID');
    }
    conversation = await AIConversation.findOne({ _id: conversationId, roomId, userId });
    if (!conversation) {
      throw new ApiError(404, 'Conversation not found');
    }
    conversation.updatedAt = new Date();
    await conversation.save();
  } else {
    conversation = await AIConversation.create({
      roomId,
      userId,
      title: question.trim().slice(0, 60),
    });
  }

  await AIMessage.create({
    conversationId: conversation._id,
    roomId,
    userId,
    role: 'user',
    content: question.trim(),
    action,
    status: 'complete',
  });

  const assistantMsg = await AIMessage.create({
    conversationId: conversation._id,
    roomId,
    userId,
    role: 'assistant',
    content: '',
    action,
    status: 'streaming',
  });

  const messageId = assistantMsg._id.toString();
  const abortController = new AbortController();
  activeGenerations.set(activeKey, { messageId, abortController });

  runAgentLoop({
    room,
    userId,
    conversationId: conversation._id.toString(),
    assistantMsgId: assistantMsg._id,
    messageId,
    question: question.trim(),
    action,
    currentFileId,
    selection,
    includeLastRun,
    includeDebugState,
    abortController,
    activeKey,
  }).catch(() => {});

  return {
    conversationId: conversation._id.toString(),
    messageId,
  };
}

async function runAgentLoop({
  room,
  userId,
  conversationId,
  assistantMsgId,
  messageId,
  question,
  action,
  currentFileId,
  selection,
  includeLastRun,
  includeDebugState,
  abortController,
  activeKey,
}) {
  const roomId = room.roomId;
  const timeoutTimer = setTimeout(() => {
    abortController.abort(new Error('TIMEOUT'));
  }, env.AI_REQUEST_TIMEOUT_MS);

  let accumulatedText = '';
  let tokenBuffer = '';
  let flushTimer = null;
  const proposedEdits = [];
  const totalUsage = { inputTokens: 0, outputTokens: 0 };

  const flushTokens = () => {
    if (!tokenBuffer) return;
    emitToUser(userId, 'ai:token', { messageId, text: tokenBuffer });
    tokenBuffer = '';
  };

  const queueToken = (chunk) => {
    accumulatedText += chunk;
    tokenBuffer += chunk;
    if (!flushTimer) {
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flushTokens();
      }, TOKEN_BATCH_INTERVAL_MS);
    }
  };

  try {
    emitToUser(userId, 'ai:status', { messageId, phase: 'retrieving' });

    const { messages, ragUnavailable, filesByPath } = await buildAIContext({
      room,
      userId,
      conversationId,
      question,
      currentFileId,
      selection,
      includeLastRun,
      includeDebugState,
    });

    if (ragUnavailable) {
      emitToUser(userId, 'ai:status', {
        messageId,
        phase: 'thinking',
        note: 'Semantic index unavailable; using active file context',
      });
    } else {
      emitToUser(userId, 'ai:status', { messageId, phase: 'thinking' });
    }

    const system = buildSystemPrompt(action);
    const llm = getLLMProvider();
    const workingMessages = [...messages];

    for (let round = 0; round < env.AI_MAX_TOOL_ROUNDS; round++) {
      if (abortController.signal.aborted) break;

      let wroteInRound = false;
      const result = await llm.streamChat({
        system,
        messages: workingMessages,
        tools: AI_TOOLS,
        signal: abortController.signal,
        onToken: (tok) => {
          if (!wroteInRound) {
            wroteInRound = true;
            emitToUser(userId, 'ai:status', { messageId, phase: 'writing' });
          }
          queueToken(tok);
        },
      });

      totalUsage.inputTokens += result.usage?.inputTokens || 0;
      totalUsage.outputTokens += result.usage?.outputTokens || 0;

      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      flushTokens();

      if (!result.toolCalls || result.toolCalls.length === 0) {
        break;
      }

      workingMessages.push({
        role: 'assistant',
        content: result.text || '',
        toolCalls: result.toolCalls,
      });

      for (const tc of result.toolCalls) {
        if (abortController.signal.aborted) break;
        emitToUser(userId, 'ai:status', { messageId, phase: `using_tool:${tc.name}` });

        const toolOutput = await executeToolCall({
          roomId,
          userId,
          assistantMessageId: assistantMsgId,
          toolCall: tc,
          proposedEdits,
        });

        workingMessages.push({
          role: 'tool',
          toolCallId: tc.id,
          name: tc.name,
          content: `<tool_result name="${tc.name}">\n${JSON.stringify(toolOutput)}\n</tool_result>`,
        });
      }

      if (round === env.AI_MAX_TOOL_ROUNDS - 1) {
        emitToUser(userId, 'ai:status', { messageId, phase: 'writing' });
        const finalPass = await llm.streamChat({
          system,
          messages: workingMessages,
          tools: [],
          signal: abortController.signal,
          onToken: queueToken,
        });
        totalUsage.inputTokens += finalPass.usage?.inputTokens || 0;
        totalUsage.outputTokens += finalPass.usage?.outputTokens || 0;
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        flushTokens();
      }
    }

    const wasStopped = abortController.signal.aborted;
    const citations = parseAndValidateCitations(accumulatedText, filesByPath);

    if (citations.length > 0) {
      emitToUser(userId, 'ai:citations', { messageId, citations });
    }

    const finalStatus = wasStopped ? 'stopped' : 'complete';
    await AIMessage.updateOne(
      { _id: assistantMsgId },
      {
        $set: {
          content: accumulatedText,
          citations,
          status: finalStatus,
          usage: totalUsage,
        },
      }
    );

    emitToUser(userId, 'ai:done', {
      messageId,
      usage: totalUsage,
      status: finalStatus,
    });
  } catch (error) {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    flushTokens();

    const isAborted =
      error?.name === 'AbortError' || abortController.signal.aborted;
    const isTimeout =
      isAborted && abortController.signal.reason?.message === 'TIMEOUT';

    if (isAborted && !isTimeout) {
      await AIMessage.updateOne(
        { _id: assistantMsgId },
        {
          $set: {
            content: accumulatedText,
            status: 'stopped',
            usage: totalUsage,
          },
        }
      );
      emitToUser(userId, 'ai:done', {
        messageId,
        usage: totalUsage,
        status: 'stopped',
      });
    } else {
      const safeMessage = isTimeout
        ? 'AI request timed out. Please try a shorter question.'
        : error instanceof LLMError
          ? error.message
          : 'AI service is unavailable';

      await AIMessage.updateOne(
        { _id: assistantMsgId },
        {
          $set: {
            content: accumulatedText,
            status: 'error',
            errorMessage: safeMessage.slice(0, 280),
            usage: totalUsage,
          },
        }
      );
      emitToUser(userId, 'ai:error', {
        messageId,
        message: safeMessage,
      });
    }
  } finally {
    clearTimeout(timeoutTimer);
    activeGenerations.delete(activeKey);
  }
}

/**
 * Aborts an active AI generation for the requesting user in a room.
 */
export function stopGeneration(roomId, userId, messageId) {
  const activeKey = `${roomId}:${userId}`;
  const entry = activeGenerations.get(activeKey);
  if (entry && (!messageId || entry.messageId === messageId)) {
    entry.abortController.abort(new Error('USER_STOP'));
    return true;
  }
  return false;
}

/**
 * Aborts active AI generation for a user when they leave or are kicked.
 */
export function abortUserRoomGenerations(roomId, userId) {
  const entry = activeGenerations.get(`${roomId}:${userId}`);
  if (entry) {
    entry.abortController.abort(new Error('USER_REMOVED'));
  }
}

/**
 * Aborts all active AI generations in a room when the room is deleted.
 */
export function abortRoomGenerations(roomId) {
  for (const [key, entry] of activeGenerations.entries()) {
    if (key.startsWith(`${roomId}:`)) {
      entry.abortController.abort(new Error('ROOM_DELETED'));
    }
  }
}

/**
 * Lists the current user's AI conversations in a room (newest first).
 */
export async function listConversations(roomId, userId) {
  return AIConversation.find({ roomId, userId })
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();
}

/**
 * Lists paginated messages for a conversation owned by the requesting user (oldest first).
 */
export async function getConversationMessages(roomId, userId, conversationId, { limit = 50 } = {}) {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    throw new ApiError(400, 'Invalid conversation ID');
  }
  const conv = await AIConversation.findOne({ _id: conversationId, roomId, userId }).lean();
  if (!conv) {
    throw new ApiError(404, 'Conversation not found');
  }

  const messages = await AIMessage.find({ conversationId, roomId, userId })
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean();

  return { conversation: conv, messages };
}

/**
 * Deletes one of the user's AI conversations and its messages.
 */
export async function deleteConversation(roomId, userId, conversationId) {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    throw new ApiError(400, 'Invalid conversation ID');
  }
  const deleted = await AIConversation.findOneAndDelete({ _id: conversationId, roomId, userId });
  if (!deleted) {
    throw new ApiError(404, 'Conversation not found');
  }
  await AIMessage.deleteMany({ conversationId, roomId, userId });
}

/**
 * Updates the status of a proposed edit ("applied" | "dismissed") for the message owner.
 */
export async function updateEditStatus(roomId, userId, editId, status) {
  const msg = await AIMessage.findOneAndUpdate(
    { roomId, userId, 'edits.editId': editId },
    { $set: { 'edits.$.status': status } },
    { returnDocument: 'after' }
  ).lean();

  if (!msg) {
    throw new ApiError(404, 'Edit suggestion not found');
  }
  const updatedEdit = msg.edits.find((e) => e.editId === editId);
  if (status === 'applied' && updatedEdit) {
    await activityService.logActivity(roomId, userId, 'ai.edit_applied', {
      filePath: updatedEdit.filePath,
    });
  }
  return { messageId: msg._id.toString(), edit: updatedEdit };
}

/**
 * Shares an assistant message into the Step 6 room chat.
 */
export async function shareMessageToChat(roomId, userId, messageId) {
  if (!mongoose.Types.ObjectId.isValid(messageId)) {
    throw new ApiError(400, 'Invalid message ID');
  }
  const aiMsg = await AIMessage.findOne({
    _id: messageId,
    roomId,
    userId,
    role: 'assistant',
  }).lean();

  if (!aiMsg || !aiMsg.content?.trim()) {
    throw new ApiError(404, 'AI message not found');
  }

  const sharedText = `**Shared from DevDynamics AI:**\n\n${aiMsg.content}`.slice(0, 4000);
  const chatMessage = await chatService.createMessage(roomId, userId, {
    text: sharedText,
    type: 'text',
  });

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('chat:message', {
      roomId,
      message: chatMessage,
    });
  }

  return chatMessage;
}

/**
 * Deletes all AI conversations and messages for a user in a room (on kick/leave).
 */
export async function deleteUserRoomAI(roomId, userId) {
  abortUserRoomGenerations(roomId, userId);
  await Promise.all([
    AIConversation.deleteMany({ roomId, userId }),
    AIMessage.deleteMany({ roomId, userId }),
  ]);
}

/**
 * Deletes all AI conversations and messages for a deleted room.
 */
export async function deleteRoomAI(roomId) {
  abortRoomGenerations(roomId);
  await Promise.all([
    AIConversation.deleteMany({ roomId }),
    AIMessage.deleteMany({ roomId }),
  ]);
}

/**
 * Marks any leftover "streaming" messages from an unexpected server restart as error: interrupted.
 */
export async function markStaleStreamingMessagesAsError() {
  await AIMessage.updateMany(
    { status: 'streaming' },
    {
      $set: {
        status: 'error',
        errorMessage: 'error: interrupted',
      },
    }
  );
}
