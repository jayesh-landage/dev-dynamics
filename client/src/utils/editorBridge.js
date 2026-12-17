let activeBridge = null;

/**
 * Registers the active Monaco editor callbacks for chat code-sharing and insertion.
 * @param {{ getShareableCode: () => object|null, insertCode: (snippet: string) => boolean }|null} bridge
 */
export function registerEditorBridge(bridge) {
  activeBridge = bridge;
}

/**
 * Returns selected code (or entire active file) from the active Monaco editor.
 * @returns {{ text: string, language: string, fileName: string, isSelection: boolean }|{ error: string }|null}
 */
export function getShareableEditorCode() {
  if (!activeBridge) return null;
  return activeBridge.getShareableCode();
}

/**
 * Inserts a code snippet at the active Monaco editor's current cursor/selection.
 * @param {string} snippet
 * @returns {boolean}
 */
export function insertCodeIntoActiveEditor(snippet) {
  if (!activeBridge) return false;
  return activeBridge.insertCode(snippet);
}

/**
 * Scrolls the active Monaco editor to a specific 1-based line number.
 * @param {number} lineNumber
 * @returns {boolean}
 */
export function revealLineInActiveEditor(lineNumber) {
  if (!activeBridge?.revealLine) return false;
  return activeBridge.revealLine(lineNumber);
}

/**
 * Returns the active Monaco editor and monaco namespace if mounted.
 * @returns {{ editor: object, monaco: object }|null}
 */
export function getActiveEditorInstance() {
  if (!activeBridge?.getEditorInstance) return null;
  return activeBridge.getEditorInstance();
}

/**
 * Returns the 1-based selected line range in the active editor, or null if no text is selected.
 * @returns {{ startLine: number, endLine: number }|null}
 */
export function getActiveSelectionRange() {
  if (!activeBridge?.getSelectionRange) return null;
  return activeBridge.getSelectionRange();
}

/**
 * Reveals and temporarily highlights a 1-based line range in the active Monaco editor.
 * @param {number} startLine
 * @param {number} endLine
 * @returns {boolean}
 */
export function highlightRangeInActiveEditor(startLine, endLine) {
  if (!activeBridge?.highlightRange) return false;
  return activeBridge.highlightRange(startLine, endLine);
}

