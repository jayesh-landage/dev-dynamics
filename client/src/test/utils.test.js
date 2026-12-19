import { describe, expect, it, vi } from 'vitest';
import { buildFileTree } from '../utils/fileTree.js';
import { getMonacoLanguage } from '../utils/monacoLanguages.js';
import { checkEditStale } from '../utils/applyEdit.js';
import { useFileStore } from '../store/fileStore.js';
import { registerEditorBridge } from '../utils/editorBridge.js';
import { escapeCssString, sanitizeHexColor } from '../utils/color.js';

describe('Client utility tests', () => {
  it('builds a sorted file tree with folders before files', () => {
    const flat = [
      { _id: '1', name: 'z.js', path: 'z.js', type: 'file', parentId: null },
      { _id: '2', name: 'src', path: 'src', type: 'folder', parentId: null },
      { _id: '3', name: 'a.js', path: 'a.js', type: 'file', parentId: null },
      { _id: '4', name: 'index.js', path: 'src/index.js', type: 'file', parentId: '2' },
    ];
    const tree = buildFileTree(flat);
    expect(tree.map((n) => n.name)).toEqual(['src', 'a.js', 'z.js']);
    expect(tree[0].children.map((n) => n.name)).toEqual(['index.js']);
  });

  it('maps DevDynamics language keys to Monaco language IDs', () => {
    expect(getMonacoLanguage('python')).toBe('python');
    expect(getMonacoLanguage('cpp')).toBe('cpp');
    expect(getMonacoLanguage('javascript')).toBe('javascript');
  });

  it('detects stale proposed edits when editor lines no longer match originalText', async () => {
    useFileStore.setState({
      files: [{ _id: 'f1', path: 'main.js', type: 'file', language: 'javascript' }],
      activeFileId: 'f1',
    });

    registerEditorBridge({
      getEditorInstance: () => ({
        editor: {
          getModel: () => ({
            getLineCount: () => 2,
            getLineContent: (ln) => (ln === 1 ? 'const x = 999;' : 'console.log(x);'),
          }),
        },
        monaco: {},
      }),
    });

    const staleCheck = await checkEditStale({
      fileId: 'f1',
      filePath: 'main.js',
      startLine: 1,
      endLine: 1,
      originalText: 'const x = 1;',
    });
    expect(staleCheck.missing).toBe(false);
    expect(staleCheck.stale).toBe(true);

    const freshCheck = await checkEditStale({
      fileId: 'f1',
      filePath: 'main.js',
      startLine: 1,
      endLine: 1,
      originalText: 'const x = 999;',
    });
    expect(freshCheck.stale).toBe(false);
    registerEditorBridge(null);
    vi.restoreAllMocks();
  });

  it('sanitizes awareness cursor colors and escapes CSS label strings against CSS injection', () => {
    expect(sanitizeHexColor('#22c55e')).toBe('#22c55e');
    expect(sanitizeHexColor('red; } body { display: none')).toBe('#6366f1');
    expect(sanitizeHexColor('url(https://evil.test)')).toBe('#6366f1');
    expect(escapeCssString('Ada"\\nLovelace')).toBe('Ada\\"\\\\nLovelace');
  });
});
