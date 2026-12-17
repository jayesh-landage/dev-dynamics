import { useDebugStore } from '../../store/debugStore.js';

export function CallStackPanel({ trace, step, selectedFrame, isController }) {
  const setSelectedFrame = useDebugStore((state) => state.setSelectedFrame);
  const setFollowController = useDebugStore((state) => state.setFollowController);

  const frames = trace?.steps?.[step]?.st || [];

  if (frames.length === 0) {
    return (
      <div className="p-3 text-xs text-content-subtle">
        Call stack is empty
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-1.5 space-y-1">
      {frames.map((fr, idx) => {
        const filePath = trace.files?.[fr.f]?.path || '';
        const selected = idx === selectedFrame;
        return (
          <button
            key={`${fr.fn}:${fr.f}:${fr.l}:${idx}`}
            type="button"
            onClick={() => {
              if (!isController) setFollowController(false);
              setSelectedFrame(idx);
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left font-mono text-[11px] transition-colors ${
              selected
                ? 'bg-indigo-500/20 text-indigo-200'
                : 'text-content-muted hover:bg-hover/70'
            }`}
          >
            <span className="truncate font-semibold">{fr.fn}</span>
            <span className="shrink-0 text-content-muted">
              {filePath}:{fr.l}
            </span>
          </button>
        );
      })}
    </div>
  );
}
