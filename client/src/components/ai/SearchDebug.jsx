import { AlertTriangle, FileCode2, Loader2, Search } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useFileStore } from '../../store/fileStore.js';
import { useRagStore } from '../../store/ragStore.js';
import { revealLineInActiveEditor } from '../../utils/editorBridge.js';
import { IndexStatus } from './IndexStatus.jsx';

export function SearchDebug({ room }) {
  const roomId = room.roomId;
  const isViewer = room.myRole === 'viewer';

  const [query, setQuery] = useState('');
  const searchResults = useRagStore((state) => state.searchResults);
  const isSearching = useRagStore((state) => state.isSearching);
  const searchError = useRagStore((state) => state.searchError);
  const searchCode = useRagStore((state) => state.searchCode);

  const files = useFileStore((state) => state.files);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const openFile = useFileStore((state) => state.openFile);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    try {
      await searchCode(roomId, {
        query: trimmed,
        currentFileId: activeFileId || undefined,
      });
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Retrieval failed');
    }
  };

  const handleJumpToResult = (chunk) => {
    const targetFile = files.find((f) => f.type === 'file' && f.path === chunk.filePath);
    if (!targetFile) {
      toast.error(`File not found: ${chunk.filePath}`);
      return;
    }

    const switching = activeFileId !== targetFile._id;
    openFile(targetFile._id);

    setTimeout(
      () => {
        revealLineInActiveEditor(chunk.startLine);
      },
      switching ? 120 : 10
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-content-muted">
          Retrieval test (temporary)
        </span>
      </div>

      <IndexStatus roomId={roomId} isViewer={isViewer} />

      <form onSubmit={handleSubmit} className="mt-3 flex gap-1.5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-content-subtle"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search codebase (e.g. validate token)..."
            aria-label="Search codebase"
            className="w-full rounded-lg border border-border-default bg-app-bg py-1.5 pl-8 pr-3 text-xs text-content placeholder:text-content-subtle focus:border-indigo-500 outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={isSearching || !query.trim()}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Search'}
        </button>
      </form>

      <div className="mt-3 flex-1 space-y-2 overflow-y-auto">
        {searchError && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{searchError}</span>
          </div>
        )}

        {!isSearching && !searchError && searchResults.length === 0 && (
          <p className="py-6 text-center text-xs text-content-subtle">
            Run a semantic query to inspect retrieved chunks and line ranges.
          </p>
        )}

        {searchResults.map((chunk, idx) => (
          <button
            key={`${chunk.filePath}:${chunk.startLine}-${chunk.endLine}:${idx}`}
            type="button"
            onClick={() => handleJumpToResult(chunk)}
            className="w-full rounded-lg border border-border-default bg-app-bg/70 p-2.5 text-left transition-colors hover:border-indigo-500/40 hover:bg-surface"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-indigo-300">
                <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate font-mono">{chunk.filePath}</span>
              </span>
              <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-content-muted">
                L{chunk.startLine}-{chunk.endLine} &middot; {chunk.score.toFixed(2)}
              </span>
            </div>
            {chunk.symbol && (
              <p className="mt-1 font-mono text-[11px] text-emerald-400">{chunk.symbol}</p>
            )}
            <pre className="mt-1.5 max-h-24 overflow-hidden whitespace-pre-wrap break-words rounded bg-surface/90 p-2 font-mono text-[11px] text-content-muted">
              {chunk.text.slice(0, 260)}
              {chunk.text.length > 260 ? '...' : ''}
            </pre>
          </button>
        ))}
      </div>
    </div>
  );
}

