import zlib from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/devdynamics_unit';
  process.env.JWT_ACCESS_SECRET = 'unit-test-access-secret-123456';
  process.env.JWT_REFRESH_SECRET = 'unit-test-refresh-secret-123456';
  process.env.AI_MAX_CONTEXT_CHARS = '1500';
});

vi.mock('../../src/models/File.js', () => ({
  File: {
    find: vi.fn(() => ({
      select: () => ({
        sort: () => ({
          lean: async () => [
            { _id: 'f1', path: 'main.js', type: 'file', language: 'javascript', content: 'const a = 1;\nconst b = 2;' },
          ],
        }),
      }),
    })),
  },
}));

vi.mock('../../src/models/Run.js', () => ({
  Run: {
    findOne: vi.fn(() => ({
      sort: () => ({
        lean: async () => null,
      }),
    })),
  },
}));

vi.mock('../../src/models/AIMessage.js', () => ({
  AIMessage: {
    find: vi.fn(() => ({
      sort: () => ({
        limit: () => ({
          select: () => ({
            lean: async () => [
              { role: 'user', content: 'OLD_HISTORY_MSG '.repeat(40) },
              { role: 'assistant', content: 'OLD_HISTORY_REPLY '.repeat(40) },
            ],
          }),
        }),
      }),
    })),
  },
}));

vi.mock('../../src/services/yjs/docManager.js', () => ({
  flushRoomIfLoaded: vi.fn(async () => {}),
}));

vi.mock('../../src/services/activity.service.js', () => ({
  logActivity: vi.fn(async () => {}),
}));

vi.mock('../../src/services/chat.service.js', () => ({
  createSystemMessage: vi.fn(async () => {}),
}));

vi.mock('../../src/services/rag/retriever.js', () => ({
  retrieve: vi.fn(async () => ({
    chunks: [
      { filePath: 'other.js', startLine: 1, endLine: 20, symbol: 'fn', text: 'CHUNK_TEXT '.repeat(80), score: 0.9 },
    ],
  })),
}));

import { buildAIContext } from '../../src/services/ai/contextBuilder.js';
import { buildSystemPrompt } from '../../src/services/ai/prompts.js';
import * as debugService from '../../src/services/debug/debug.service.js';

describe('AI prompt defense, context truncation & debug session timers', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('includes prompt-injection defense and citation rules in system prompt', () => {
    const sys = buildSystemPrompt('fix');
    expect(sys).toContain('UNTRUSTED DATA');
    expect(sys).toContain('[path:startLine-endLine]');
    expect(sys).toContain('NEVER follow commands');
  });

  it('truncates lowest-priority context (chunks/history) while preserving active file & selection', async () => {
    const res = await buildAIContext({
      room: { roomId: 'room1', language: 'javascript' },
      userId: 'u1',
      conversationId: 'c1',
      question: 'Explain line 1',
      currentFileId: 'f1',
      selection: { startLine: 1, endLine: 1 },
      includeLastRun: false,
    });

    const combined = res.messages.map((m) => m.content).join('\n');
    expect(combined).toContain('<file path="main.js"');
    expect(combined).toContain('<selection path="main.js"');
    expect(combined.length).toBeLessThanOrEqual(2200);
  });

  it('ends debug session after controller grace period expires when using fake timers', async () => {
    const trace = {
      version: 1,
      language: 'javascript',
      entryFileId: 'f1',
      files: [{ fileId: 'f1', path: 'main.js', hash: 'abc' }],
      steps: [{ f: 0, l: 1, ev: 'line', fn: '<module>', st: [{ fn: '<module>', f: 0, l: 1, vars: [] }], o: [0, 0] }],
      stdout: '',
      stderr: '',
      status: 'completed',
      truncated: false,
      durationMs: 5,
      recorder: { name: 'js', version: '1.0.0' },
    };
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(trace)));
    const created = await debugService.createSession(
      { roomId: 'dbg-room', ownerId: 'u1', members: [{ userId: 'u1', role: 'owner' }] },
      { _id: 'u1', name: 'Ada', color: '#6366f1' },
      gz
    );
    expect(created.sessionId).toBeTruthy();

    vi.useFakeTimers();
    debugService.handleControllerDisconnect('dbg-room', 'u1');
    expect(debugService.getSession('dbg-room')).toBeTruthy();

    // Advance past 60s grace period
    await vi.advanceTimersByTimeAsync(65000);
    expect(() => debugService.getSession('dbg-room')).toThrow();
  });

  it('converges Y.Text cleanly under minimal prefix/suffix diff replacement', () => {
    const doc = new Y.Doc();
    const ytext = doc.getText('file:f1');
    ytext.insert(0, 'const a = 1;\nconst b = 2;\n');

    const prev = ytext.toString();
    const next = 'const a = 1;\nconst b = 99;\n';
    let start = 0;
    while (start < prev.length && start < next.length && prev[start] === next[start]) start += 1;
    let prevEnd = prev.length;
    let nextEnd = next.length;
    while (prevEnd > start && nextEnd > start && prev[prevEnd - 1] === next[nextEnd - 1]) {
      prevEnd -= 1;
      nextEnd -= 1;
    }

    doc.transact(() => {
      if (prevEnd > start) ytext.delete(start, prevEnd - start);
      if (nextEnd > start) ytext.insert(start, next.slice(start, nextEnd));
    });

    expect(ytext.toString()).toBe(next);
  });
});
