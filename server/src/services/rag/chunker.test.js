import { describe, expect, it } from 'vitest';
import { chunkFile, formatChunkForEmbedding } from './chunker.js';

describe('RAG chunker', () => {
  it('returns empty array for empty or whitespace-only files', () => {
    expect(chunkFile({ path: 'empty.js', language: 'javascript', content: '' })).toEqual([]);
    expect(chunkFile({ path: 'ws.js', language: 'javascript', content: '   \n\t\n  ' })).toEqual([]);
  });

  it('skips node_modules, .git, dist, build, lock files, and binary/oversized content', () => {
    expect(chunkFile({ path: 'node_modules/pkg/index.js', content: 'console.log(1);' })).toEqual([]);
    expect(chunkFile({ path: '.git/config', content: '[core]' })).toEqual([]);
    expect(chunkFile({ path: 'dist/bundle.js', content: 'var a=1;' })).toEqual([]);
    expect(chunkFile({ path: 'build/out.js', content: 'var a=1;' })).toEqual([]);
    expect(chunkFile({ path: 'package-lock.json', content: '{"lockfileVersion":3}' })).toEqual([]);
    expect(chunkFile({ path: 'bin.dat', content: 'abc\u0000def' })).toEqual([]);
    expect(
      chunkFile({ path: 'huge.js', content: 'x'.repeat(500) }, { maxFileBytes: 100 })
    ).toEqual([]);
  });

  it('keeps short files (<= 80 lines) as a single chunk with 1-based inclusive line numbers', () => {
    const lines = Array.from({ length: 40 }, (_, i) => `const line${i + 1} = ${i + 1};`);
    const content = lines.join('\n');
    const chunks = chunkFile({ path: 'short.js', language: 'javascript', content });

    expect(chunks).toHaveLength(1);
    expect(chunks[0].startLine).toBe(1);
    expect(chunks[0].endLine).toBe(40);
    expect(chunks[0].text).toBe(content);
    expect(chunks[0].hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('splits long files with overlap and accurate 1-based inclusive line ranges', () => {
    const lines = Array.from({ length: 140 }, (_, i) => `const v${i + 1} = ${i + 1};`);
    const content = lines.join('\n');
    const chunks = chunkFile(
      { path: 'long.js', language: 'javascript', content },
      { chunkLines: 60, overlapLines: 10 }
    );

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0].startLine).toBe(1);
    expect(chunks[0].endLine).toBe(60);
    expect(chunks[1].startLine).toBe(51);
    expect(chunks[chunks.length - 1].endLine).toBe(140);

    for (const chunk of chunks) {
      const expected = lines.slice(chunk.startLine - 1, chunk.endLine).join('\n');
      expect(chunk.text).toBe(expected);
    }
  });

  it('prefers cutting at function declaration boundaries and detects symbol names', () => {
    const lines = [];
    for (let i = 1; i <= 54; i++) {
      lines.push(`const pad${i} = ${i};`);
    }
    lines.push('function verifyToken(token) {');
    for (let i = 1; i <= 40; i++) {
      lines.push(`  const step${i} = ${i};`);
    }
    lines.push('}');

    const chunks = chunkFile(
      { path: 'auth.js', language: 'javascript', content: lines.join('\n') },
      { chunkLines: 60, overlapLines: 10 }
    );

    expect(chunks[0].endLine).toBe(54);
    expect(chunks.some((c) => c.symbol === 'verifyToken')).toBe(true);
  });

  it('formats enriched embedding text with file, language, and symbol metadata', () => {
    const embedded = formatChunkForEmbedding({
      path: 'src/auth.js',
      language: 'javascript',
      symbol: 'verifyToken',
      text: 'function verifyToken() {}',
    });
    expect(embedded).toContain('File: src/auth.js');
    expect(embedded).toContain('Language: javascript');
    expect(embedded).toContain('Symbol: verifyToken');
    expect(embedded).toContain('function verifyToken() {}');
  });
});

