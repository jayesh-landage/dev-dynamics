import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { resolveWatch } from '../../debug/debugEngine.js';
import { useDebugStore } from '../../store/debugStore.js';

export function WatchPanel({ roomId, trace, step, selectedFrame }) {
  const [expr, setExpr] = useState('');
  const watchesByRoom = useDebugStore((state) => state.watchesByRoom[roomId]);
  const getWatchesForRoom = useDebugStore((state) => state.getWatchesForRoom);
  const addWatch = useDebugStore((state) => state.addWatch);
  const removeWatch = useDebugStore((state) => state.removeWatch);

  const watches = watchesByRoom !== undefined ? watchesByRoom : getWatchesForRoom(roomId);
  const currStep = trace?.steps?.[step];
  const frameVars = currStep?.st?.[selectedFrame]?.vars || currStep?.st?.[0]?.vars || [];
  const globals = currStep?.g || [];

  const handleAdd = (e) => {
    e.preventDefault();
    if (!expr.trim()) return;
    addWatch(roomId, expr);
    setExpr('');
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-2">
      <form onSubmit={handleAdd} className="mb-2 flex gap-1">
        <input
          type="text"
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          placeholder="Add watch (e.g. user.name, arr[0])"
          aria-label="Add watch expression"
          className="min-w-0 flex-1 rounded border border-border-default bg-app-bg px-2 py-1 font-mono text-[11px] text-content placeholder:text-content-subtle outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          aria-label="Add watch"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border-strong bg-surface-2 text-content hover:bg-active"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </form>

      <div className="flex-1 space-y-1 overflow-y-auto">
        {watches.length === 0 ? (
          <p className="text-xs text-content-subtle">No watch expressions</p>
        ) : (
          watches.map((w) => {
            const res = trace
              ? resolveWatch(w, frameVars, globals)
              : { status: 'not_defined', value: '—', type: '' };

            return (
              <div
                key={w}
                className="flex items-center justify-between gap-2 rounded border border-border-default/80 bg-app-bg/60 px-2 py-1 font-mono text-[11px]"
              >
                <div className="min-w-0 flex-1 truncate">
                  <span className="text-indigo-300">{w}</span>
                  <span className="mx-1 text-content-subtle">=</span>
                  <span
                    className={
                      res.status === 'ok'
                        ? 'text-content'
                        : 'italic text-content-subtle'
                    }
                  >
                    {res.value}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeWatch(roomId, w)}
                  aria-label={`Remove watch ${w}`}
                  className="text-content-subtle hover:text-rose-300"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
