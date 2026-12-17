import { Check, Hand, X } from 'lucide-react';

export function ControlRequestToast({ request, onAccept, onDecline }) {
  if (!request) return null;

  return (
    <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
      <div className="flex items-center gap-1.5">
        <Hand className="h-3.5 w-3.5 text-amber-400" />
        <span>
          <strong>{request.name}</strong> wants control of the debugger
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onAccept(request.userId)}
          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-emerald-500"
        >
          <Check className="h-3 w-3" />
          Hand over
        </button>
        <button
          type="button"
          onClick={onDecline}
          className="inline-flex items-center gap-1 rounded border border-border-strong bg-surface px-2 py-0.5 text-[11px] text-content-muted hover:bg-hover"
        >
          <X className="h-3 w-3" />
          Decline
        </button>
      </div>
    </div>
  );
}
