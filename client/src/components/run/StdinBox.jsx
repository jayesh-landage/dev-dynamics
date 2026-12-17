import { useRunStore } from '../../store/runStore.js';

export function StdinBox({ roomId }) {
  const getStdinForRoom = useRunStore((state) => state.getStdinForRoom);
  const setStdinForRoom = useRunStore((state) => state.setStdinForRoom);
  const stdin = getStdinForRoom(roomId);

  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <label htmlFor="run-stdin" className="text-xs font-medium text-content-muted">
          Standard Input (stdin)
        </label>
        <span className="text-[11px] text-content-subtle">Used as standard input</span>
      </div>
      <textarea
        id="run-stdin"
        value={stdin}
        maxLength={10240}
        onChange={(e) => setStdinForRoom(roomId, e.target.value)}
        placeholder="Enter input lines passed to your program's stdin..."
        className="flex-1 resize-none rounded-xl border border-border-default bg-app-bg p-3 font-mono text-xs text-content placeholder:text-content-subtle focus:border-indigo-500 outline-none"
      />
    </div>
  );
}

