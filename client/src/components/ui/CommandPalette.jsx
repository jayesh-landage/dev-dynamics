import { FileCode2, Search, Terminal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

function fuzzyMatch(query, target) {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (t.includes(q)) return true;
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi += 1;
  }
  return qi === q.length;
}

export function CommandPalette({
  isOpen,
  mode = 'commands', // 'commands' | 'files'
  onClose,
  files = [],
  actions = [],
  onSelectFile,
}) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen, mode]);

  const items = useMemo(() => {
    const cleanQuery = query.trim();
    const isFileMode = mode === 'files' || cleanQuery.startsWith('>');

    if (mode === 'files' && !cleanQuery.startsWith('>')) {
      return files
        .filter((f) => f.type === 'file' && fuzzyMatch(cleanQuery, f.path))
        .slice(0, 30)
        .map((f) => ({
          id: `file:${f._id}`,
          label: f.name,
          subtitle: f.path,
          kind: 'file',
          disabled: false,
          onRun: () => onSelectFile?.(f._id),
        }));
    }

    const q = isFileMode && cleanQuery.startsWith('>') ? cleanQuery.slice(1).trim() : cleanQuery;
    const matchedActions = actions
      .filter((a) => fuzzyMatch(q, `${a.label} ${a.keywords || ''}`))
      .map((a) => ({ ...a, kind: 'action' }));

    const matchedFiles = q
      ? files
          .filter((f) => f.type === 'file' && fuzzyMatch(q, f.path))
          .slice(0, 10)
          .map((f) => ({
            id: `file:${f._id}`,
            label: f.name,
            subtitle: f.path,
            kind: 'file',
            disabled: false,
            onRun: () => onSelectFile?.(f._id),
          }))
      : [];

    return [...matchedActions, ...matchedFiles];
  }, [query, mode, files, actions, onSelectFile]);

  if (!isOpen) return null;

  const clampedIdx = Math.min(activeIdx, Math.max(0, items.length - 1));

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = items[clampedIdx];
      if (chosen && !chosen.disabled) {
        onClose();
        chosen.onRun?.();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-20 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border-default bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border-default px-3 py-2.5">
          <Search className="h-4 w-4 text-content-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              mode === 'files'
                ? 'Quick open file by name...'
                : 'Type a command or file name...'
            }
            aria-label="Command palette search"
            className="flex-1 bg-transparent text-sm text-content placeholder:text-content-subtle outline-none"
          />
          <kbd className="rounded border border-border-strong px-1.5 py-0.5 font-mono text-[10px] text-content-muted">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <p className="py-6 text-center text-xs text-content-muted">No matching commands or files</p>
          ) : (
            items.map((item, idx) => {
              const active = idx === clampedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    if (item.disabled) return;
                    onClose();
                    item.onRun?.();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                    item.disabled
                      ? 'cursor-not-allowed opacity-45'
                      : active
                      ? 'bg-accent text-accent-contrast'
                      : 'text-content hover:bg-hover'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {item.kind === 'file' ? (
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    ) : (
                      <Terminal className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item.label}</div>
                      {item.subtitle && (
                        <div className="truncate font-mono text-[10px] opacity-75">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  {item.shortcut && (
                    <kbd className="shrink-0 rounded border border-current/25 px-1.5 py-0.5 font-mono text-[10px] opacity-80">
                      {item.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
