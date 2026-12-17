import {
  FileCode2,
  Map as MapIcon,
  Minus,
  Moon,
  Plus,
  Settings2,
  Sparkles,
  Sun,
  WrapText,
} from 'lucide-react';
import { useState } from 'react';
import { useEditorStore } from '../../store/editorStore.js';
import { getLanguageMeta } from '../../utils/monacoLanguages.js';
import { Badge } from '../ui/Badge.jsx';
import { CollaboratorsBar } from './CollaboratorsBar.jsx';
import { EditorSettingsModal } from './EditorSettingsModal.jsx';
import { DebugButton } from '../debug/DebugButton.jsx';
import { RunButton } from '../run/RunButton.jsx';
import { SyncStatus } from './SyncStatus.jsx';

export function EditorToolbar({
  file,
  status,
  synced,
  isSaving,
  isViewer,
  isRunning,
  isDebugRecording,
  isConnected,
  onRun,
  onDebug,
  onFormatDocument,
}) {
  const {
    theme,
    fontSize,
    tabSize,
    minimap,
    wordWrap,
    toggleTheme,
    increaseFontSize,
    decreaseFontSize,
    setTabSize,
    toggleMinimap,
    toggleWordWrap,
  } = useEditorStore();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const langMeta = getLanguageMeta(file?.language || 'javascript');
  const isDark = theme !== 'light' && theme !== 'solarized-light';
  const isWrapOn = wordWrap === 'on';

  return (
    <div
      role="toolbar"
      aria-label="Editor controls"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default bg-surface/80 px-3 py-2"
    >
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-content">
          <FileCode2 className="h-4 w-4 text-accent" aria-hidden="true" />
          <span className="font-mono">{file?.name || 'main.js'}</span>
        </span>
        <Badge variant="violet">{langMeta.label}</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <CollaboratorsBar activeFileId={file?._id} />
        <div
          role="group"
          aria-label="Font size"
          className="inline-flex items-center rounded-lg border border-border-default bg-app-bg"
        >
          <button
            type="button"
            onClick={decreaseFontSize}
            aria-label="Decrease font size"
            title="Decrease font size"
            className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-l-lg text-content-muted hover:bg-hover hover:text-content"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="px-2 font-mono text-[11px] text-content" aria-label={`Font size ${fontSize}px`}>
            {fontSize}px
          </span>
          <button
            type="button"
            onClick={increaseFontSize}
            aria-label="Increase font size"
            title="Increase font size"
            className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-r-lg text-content-muted hover:bg-hover hover:text-content"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div
          role="group"
          aria-label="Tab size"
          className="inline-flex items-center rounded-lg border border-border-default bg-app-bg p-0.5 text-[11px]"
        >
          {[2, 4].map((size) => (
            <button
              key={size}
              type="button"
              aria-pressed={tabSize === size}
              onClick={() => setTabSize(size)}
              title={`Tab size: ${size} spaces`}
              className={`min-h-[24px] rounded-md px-2 font-mono transition-colors ${
                tabSize === size
                  ? 'bg-accent text-accent-contrast'
                  : 'text-content-muted hover:text-content'
              }`}
            >
              {size}sp
            </button>
          ))}
        </div>

        <span role="separator" aria-orientation="vertical" className="mx-0.5 h-5 w-px bg-border-default" />

        <div role="group" aria-label="View toggles" className="inline-flex items-center gap-1">
          <button
            type="button"
            aria-pressed={isDark}
            onClick={toggleTheme}
            aria-label="Toggle dark editor theme"
            title={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
            className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg border border-border-default bg-app-bg px-2 text-xs text-content-muted hover:bg-hover hover:text-content"
          >
            {isDark ? (
              <Moon className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            aria-pressed={minimap}
            onClick={toggleMinimap}
            aria-label="Toggle minimap"
            title="Toggle minimap"
            className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2 text-xs transition-colors ${
              minimap
                ? 'border-accent/40 bg-accent/15 text-accent'
                : 'border-border-default bg-app-bg text-content-muted hover:text-content'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Map</span>
          </button>

          <button
            type="button"
            aria-pressed={isWrapOn}
            onClick={toggleWordWrap}
            aria-label="Toggle word wrap"
            title="Toggle word wrap"
            className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2 text-xs transition-colors ${
              isWrapOn
                ? 'border-accent/40 bg-accent/15 text-accent'
                : 'border-border-default bg-app-bg text-content-muted hover:text-content'
            }`}
          >
            <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Wrap</span>
          </button>
        </div>

        <button
          type="button"
          aria-disabled={isViewer}
          onClick={() => {
            if (!isViewer) onFormatDocument?.();
          }}
          title={isViewer ? 'Formatting disabled in view-only mode' : 'Format document'}
          className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-border-default bg-app-bg px-2.5 text-xs text-content transition-colors ${
            isViewer ? 'cursor-not-allowed opacity-50' : 'hover:bg-hover'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-violet-500 dark:text-violet-400" aria-hidden="true" />
          <span className="hidden md:inline">Format</span>
        </button>

        <span role="separator" aria-orientation="vertical" className="mx-0.5 h-5 w-px bg-border-default" />

        <RunButton
          language={file?.language}
          isViewer={isViewer}
          isRunning={isRunning}
          isConnected={isConnected}
          hasActiveFile={Boolean(file)}
          onRun={onRun}
        />

        <DebugButton
          language={file?.language}
          isViewer={isViewer}
          isRecording={isDebugRecording}
          isConnected={isConnected}
          hasActiveFile={Boolean(file)}
          onDebug={onDebug}
        />

        <SyncStatus status={status} synced={synced} isSaving={isSaving} />

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Editor settings"
          title="Editor settings"
          className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg border border-border-default bg-app-bg text-content-muted hover:bg-hover hover:text-content"
        >
          <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <EditorSettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

