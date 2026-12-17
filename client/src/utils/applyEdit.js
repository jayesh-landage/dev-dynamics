import { fileService } from '../services/file.service.js';
import { useFileStore } from '../store/fileStore.js';
import { getActiveEditorInstance, highlightRangeInActiveEditor } from './editorBridge.js';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Ensures the target file is open and bound in Monaco, returning { editor, model, monaco }.
 * @param {string} fileId
 */
async function openAndWaitForModel(fileId) {
  const fileStore = useFileStore.getState();
  if (fileStore.activeFileId !== fileId) {
    fileStore.openFile(fileId);
    for (let i = 0; i < 20; i++) {
      await wait(50);
      const inst = getActiveEditorInstance();
      if (inst?.editor?.getModel() && useFileStore.getState().activeFileId === fileId) {
        return inst;
      }
    }
  }
  return getActiveEditorInstance();
}

/**
 * Checks whether the target file still exists and whether the lines match edit.originalText.
 * @param {object} edit
 * @returns {Promise<{ missing: boolean, stale: boolean, currentText?: string, file?: object }>}
 */
export async function checkEditStale(edit) {
  const files = useFileStore.getState().files;
  if (edit.createFile) {
    const exists = files.some((f) => f.type === 'file' && f.path === edit.filePath);
    return { missing: false, stale: exists };
  }

  const targetFile =
    files.find((f) => f.type === 'file' && f._id === edit.fileId) ||
    files.find((f) => f.type === 'file' && f.path === edit.filePath);

  if (!targetFile) {
    return { missing: true, stale: false };
  }

  const inst = await openAndWaitForModel(targetFile._id);
  const model = inst?.editor?.getModel();
  if (!model) {
    return { missing: true, stale: false };
  }

  const lineCount = model.getLineCount();
  if (edit.startLine < 1 || edit.endLine > lineCount) {
    return { missing: false, stale: true, currentText: '', file: targetFile };
  }

  const currentLines = [];
  for (let ln = edit.startLine; ln <= edit.endLine; ln++) {
    currentLines.push(model.getLineContent(ln));
  }
  const currentText = currentLines.join('\n');

  return {
    missing: false,
    stale: currentText !== (edit.originalText || ''),
    currentText,
    file: targetFile,
  };
}

/**
 * Applies a proposed AI edit through Monaco's executeEdits (single undoable Yjs operation).
 * @param {string} roomId
 * @param {object} edit
 * @returns {Promise<{ ok: boolean, message?: string, undo?: () => boolean }>}
 */
export async function applySuggestionToEditor(roomId, edit) {
  if (edit.createFile) {
    const parts = edit.filePath.split('/').filter(Boolean);
    const name = parts[parts.length - 1];
    const created = await fileService.createItem(roomId, {
      name,
      type: 'file',
      parentId: null,
    });
    useFileStore.getState().applySocketChange({ action: 'created', item: created });
    const inst = await openAndWaitForModel(created._id);
    const editor = inst?.editor;
    const model = editor?.getModel();
    if (!editor || !model) {
      return { ok: false, message: 'Created file, but editor was not ready to insert content.' };
    }

    const fullRange = model.getFullModelRange();
    editor.pushUndoStop();
    editor.executeEdits('ai-create-file', [
      { range: fullRange, text: edit.newText, forceMoveMarkers: true },
    ]);
    editor.pushUndoStop();
    return { ok: true };
  }

  const files = useFileStore.getState().files;
  const targetFile =
    files.find((f) => f.type === 'file' && f._id === edit.fileId) ||
    files.find((f) => f.type === 'file' && f.path === edit.filePath);

  if (!targetFile) {
    return { ok: false, message: `File "${edit.filePath}" no longer exists` };
  }

  const inst = await openAndWaitForModel(targetFile._id);
  const editor = inst?.editor;
  const monaco = inst?.monaco;
  const model = editor?.getModel();
  if (!editor || !monaco || !model) {
    return { ok: false, message: 'Editor is not ready' };
  }

  const lineCount = model.getLineCount();
  const startLine = Math.max(1, Math.min(edit.startLine, lineCount));
  const endLine = Math.max(startLine, Math.min(edit.endLine, lineCount));
  const endCol = model.getLineMaxColumn(endLine);

  const range = new monaco.Range(startLine, 1, endLine, endCol);

  editor.pushUndoStop();
  const applied = editor.executeEdits('ai-apply-suggestion', [
    {
      range,
      text: edit.newText,
      forceMoveMarkers: true,
    },
  ]);
  editor.pushUndoStop();

  if (!applied) {
    return { ok: false, message: 'Editor rejected edit (read-only or invalid range)' };
  }

  const newLineCount = edit.newText.split(/\r?\n/).length;
  highlightRangeInActiveEditor(startLine, startLine + newLineCount - 1);

  return {
    ok: true,
    undo: () => {
      editor.focus();
      return editor.trigger('ai-undo', 'undo', null);
    },
  };
}
