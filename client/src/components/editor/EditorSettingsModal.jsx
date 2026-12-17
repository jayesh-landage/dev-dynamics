import { RotateCcw } from 'lucide-react';
import { useEditorStore } from '../../store/editorStore.js';
import { EDITOR_THEME_OPTIONS } from '../../utils/monacoThemes.js';
import { Modal } from '../ui/Modal.jsx';

const FONT_FAMILIES = [
  { label: 'JetBrains Mono', value: "'JetBrains Mono', 'Fira Code', ui-monospace, monospace" },
  { label: 'Fira Code', value: "'Fira Code', ui-monospace, monospace" },
  { label: 'Cascadia Code', value: "'Cascadia Code', Consolas, ui-monospace, monospace" },
  { label: 'System Monospace', value: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
];

export function EditorSettingsModal({ isOpen, onClose }) {
  const settings = useEditorStore();

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Editor Settings" size="md">
      <div className="space-y-4 text-xs">
        <div className="flex items-center justify-between rounded-lg border border-border-default bg-surface-2/60 p-2.5">
          <div>
            <div className="font-medium text-content">Match app theme</div>
            <div className="text-[11px] text-content-muted">
              Automatically switch editor theme with Light/Dark mode
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.matchAppTheme}
            onChange={(e) => settings.setSetting('matchAppTheme', e.target.checked)}
            aria-label="Match app theme"
            className="h-4 w-4 accent-indigo-500"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-medium text-content">Editor theme</span>
            <select
              disabled={settings.matchAppTheme}
              value={settings.theme}
              onChange={(e) => settings.setSetting('theme', e.target.value)}
              className="w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-content disabled:opacity-50"
            >
              {EDITOR_THEME_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-content">Font family</span>
            <select
              value={settings.fontFamily}
              onChange={(e) => settings.setSetting('fontFamily', e.target.value)}
              className="w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-content"
            >
              {FONT_FAMILIES.map((f) => (
                <option key={f.label} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-content">Font size ({settings.fontSize}px)</span>
            <input
              type="range"
              min={12}
              max={24}
              value={settings.fontSize}
              onChange={(e) => settings.setSetting('fontSize', Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </label>

          <label className="space-y-1">
            <span className="font-medium text-content">Line height ({settings.lineHeight}px)</span>
            <input
              type="range"
              min={16}
              max={34}
              value={settings.lineHeight}
              onChange={(e) => settings.setSetting('lineHeight', Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </label>

          <label className="space-y-1">
            <span className="font-medium text-content">Render whitespace</span>
            <select
              value={settings.renderWhitespace}
              onChange={(e) => settings.setSetting('renderWhitespace', e.target.value)}
              className="w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-content"
            >
              <option value="none">None</option>
              <option value="selection">Selection</option>
              <option value="boundary">Boundary</option>
              <option value="all">All</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-content">Line numbers</span>
            <select
              value={settings.lineNumbers}
              onChange={(e) => settings.setSetting('lineNumbers', e.target.value)}
              className="w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-content"
            >
              <option value="on">On</option>
              <option value="off">Off</option>
              <option value="relative">Relative</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          {[
            { key: 'fontLigatures', label: 'Font ligatures' },
            { key: 'insertSpaces', label: 'Insert spaces (vs tabs)' },
            { key: 'bracketPairColorization', label: 'Bracket pair colors' },
            { key: 'smoothCursor', label: 'Smooth caret animation' },
            { key: 'formatOnPaste', label: 'Format on paste' },
            { key: 'minimap', label: 'Show minimap' },
          ].map(({ key, label }) => (
            <label
              key={key}
              className="flex items-center justify-between rounded-lg border border-border-default bg-surface-2/50 px-2.5 py-2"
            >
              <span className="text-content">{label}</span>
              <input
                type="checkbox"
                checked={Boolean(settings[key])}
                onChange={(e) => settings.setSetting(key, e.target.checked)}
                className="h-3.5 w-3.5 accent-indigo-500"
              />
            </label>
          ))}
        </div>

        <div className="flex justify-between border-t border-border-default pt-3">
          <button
            type="button"
            onClick={settings.resetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-2 px-3 py-1.5 text-xs text-content hover:bg-hover"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-accent-contrast hover:bg-accent-hover"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
