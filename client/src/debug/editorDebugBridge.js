import { getActiveEditorInstance } from '../utils/editorBridge.js';

let bpDecorationIds = [];
let stepDecorationIds = [];

/**
 * Updates Monaco glyph-margin breakpoint decorations for the active file.
 * @param {string} activeFileId
 * @param {Array<{ id: string, fileId: string, line: number, enabled: boolean }>} breakpoints
 */
export function renderBreakpointDecorations(activeFileId, breakpoints) {
  const inst = getActiveEditorInstance();
  if (!inst?.editor || !inst?.monaco) return;
  const { editor, monaco } = inst;
  const model = editor.getModel();
  if (!model) return;

  const lineCount = model.getLineCount();
  const decs = (breakpoints || [])
    .filter((bp) => bp.fileId === activeFileId && bp.line >= 1 && bp.line <= lineCount)
    .map((bp) => ({
      range: new monaco.Range(bp.line, 1, bp.line, 1),
      options: {
        isWholeLine: false,
        glyphMarginClassName: bp.enabled !== false ? 'debug-bp-glyph' : 'debug-bp-glyph-disabled',
        glyphMarginHoverMessage: {
          value: bp.enabled !== false ? 'Breakpoint (click to remove)' : 'Disabled breakpoint',
        },
      },
    }));

  bpDecorationIds = editor.deltaDecorations(bpDecorationIds, decs);
}

/**
 * Updates the active debug step line highlight, glyph arrow, and optional inline variable values.
 * @param {{
 *   activeFileId: string,
 *   targetFileId: string|null,
 *   line: number|null,
 *   isException?: boolean,
 *   inlineText?: string
 * }} params
 */
export function renderStepDecorations({
  activeFileId,
  targetFileId,
  line,
  isException = false,
  inlineText = '',
}) {
  const inst = getActiveEditorInstance();
  if (!inst?.editor || !inst?.monaco) return;
  const { editor, monaco } = inst;
  const model = editor.getModel();
  if (!model) return;

  if (!targetFileId || targetFileId !== activeFileId || !line) {
    stepDecorationIds = editor.deltaDecorations(stepDecorationIds, []);
    return;
  }

  const clampedLine = Math.max(1, Math.min(line, model.getLineCount()));
  const endCol = model.getLineMaxColumn(clampedLine);

  const options = {
    isWholeLine: true,
    className: isException ? 'debug-step-line-error' : 'debug-step-line',
    glyphMarginClassName: isException ? 'debug-step-glyph-error' : 'debug-step-glyph',
  };

  if (inlineText) {
    options.after = {
      content: `  ${inlineText}`,
      inlineClassName: 'debug-inline-values',
    };
  }

  stepDecorationIds = editor.deltaDecorations(stepDecorationIds, [
    {
      range: new monaco.Range(clampedLine, 1, clampedLine, endCol),
      options,
    },
  ]);

  editor.revealLineInCenter(clampedLine, monaco.editor.ScrollType.Smooth);
}

export function clearDebugDecorations() {
  const inst = getActiveEditorInstance();
  if (!inst?.editor) return;
  bpDecorationIds = inst.editor.deltaDecorations(bpDecorationIds, []);
  stepDecorationIds = inst.editor.deltaDecorations(stepDecorationIds, []);
}
