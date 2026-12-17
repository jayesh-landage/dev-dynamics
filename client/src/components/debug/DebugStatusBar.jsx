import { AlertTriangle, Bot, Eye, Hand, ShieldAlert, UserCheck } from 'lucide-react';
import { useAuthStore } from '../../store/authStore.js';
import { useDebugStore } from '../../store/debugStore.js';
import { useRoomStore } from '../../store/roomStore.js';

export function DebugStatusBar({
  room,
  session,
  trace,
  step,
  isController,
  onHandover,
  onRequestControl,
  onTakeControl,
  onAskAI,
}) {
  const user = useAuthStore((state) => state.user);
  const currentUserId = user?._id || user?.id;
  const onlineUsers = useRoomStore((state) => state.onlineUsers);

  const followController = useDebugStore((state) => state.followController);
  const setFollowController = useDebugStore((state) => state.setFollowController);
  const setStep = useDebugStore((state) => state.setStep);
  const inlineValues = useDebugStore((state) => state.inlineValues);
  const toggleInlineValues = useDebugStore((state) => state.toggleInlineValues);

  const isOwner = room?.myRole === 'owner';
  const isViewer = room?.myRole === 'viewer';
  const controllerName = session?.startedBy?.name || 'Controller';
  const totalSteps = trace?.steps?.length || session?.meta?.stepCount || 0;

  const eligibleTargets = onlineUsers.filter((u) => {
    if (u.userId === currentUserId) return false;
    const m = room?.members?.find((mem) => mem.userId === u.userId);
    return m && (m.role === 'editor' || m.role === 'owner');
  });

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default/80 bg-app-bg/60 px-3 py-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
          <UserCheck className="h-3 w-3" />
          <span>{isController ? 'You are controlling' : `Controller: ${controllerName}`}</span>
        </span>

        <span className="font-mono text-[11px] text-content-muted">
          Step {Math.min(step + 1, Math.max(1, totalSteps))} / {totalSteps}
        </span>

        {trace?.status && (
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
              trace.status === 'completed'
                ? 'bg-emerald-500/15 text-emerald-300'
                : trace.status === 'exception'
                ? 'bg-rose-500/15 text-rose-300'
                : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {trace.status}
          </span>
        )}

        {trace?.truncated && (
          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
            <AlertTriangle className="h-3 w-3" />
            Truncated
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={toggleInlineValues}
          aria-pressed={inlineValues}
          className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
            inlineValues
              ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
              : 'border-border-default bg-surface text-content-muted hover:text-content'
          }`}
        >
          Inline values
        </button>

        {!isController && (
          <>
            <button
              type="button"
              onClick={() => {
                const next = !followController;
                setFollowController(next);
                if (next && session) {
                  setStep(session.step || 0);
                }
              }}
              aria-pressed={followController}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                followController
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-border-default bg-surface text-content-muted'
              }`}
            >
              <Eye className="h-3 w-3" />
              <span>Follow</span>
            </button>

            {!followController && (
              <button
                type="button"
                onClick={() => {
                  setFollowController(true);
                  setStep(session?.step || 0);
                }}
                className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-500"
              >
                Back to {controllerName}&apos;s position
              </button>
            )}

            {!isViewer && (
              <button
                type="button"
                onClick={onRequestControl}
                className="inline-flex items-center gap-1 rounded border border-border-strong bg-surface-2 px-2 py-0.5 text-[11px] text-content hover:bg-active"
              >
                <Hand className="h-3 w-3" />
                <span>Request control</span>
              </button>
            )}

            {isOwner && (
              <button
                type="button"
                onClick={onTakeControl}
                className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-amber-500/25"
              >
                <ShieldAlert className="h-3 w-3" />
                <span>Take control</span>
              </button>
            )}
          </>
        )}

        {(isController || isOwner) && eligibleTargets.length > 0 && (
          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                onHandover(e.target.value);
                e.target.value = '';
              }
            }}
            aria-label="Hand over debug control"
            className="rounded border border-border-default bg-surface px-1.5 py-0.5 text-[11px] text-content-muted outline-none"
          >
            <option value="">Hand over to...</option>
            {eligibleTargets.map((u) => (
              <option key={u.userId} value={u.userId}>
                {u.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={onAskAI}
          className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-300 hover:bg-violet-500/25"
        >
          <Bot className="h-3 w-3" />
          <span>Ask AI about this state</span>
        </button>
      </div>
    </div>
  );
}
