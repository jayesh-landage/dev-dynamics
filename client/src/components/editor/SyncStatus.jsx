import { CheckCircle2, CloudOff, Loader2 } from 'lucide-react';

export function SyncStatus({ status, synced, isSaving }) {
  if (status === 'disconnected') {
    return (
      <div
        role="status"
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-warning"
      >
        <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden lg:inline">Offline - changes will sync when reconnected</span>
        <span className="lg:hidden">Offline</span>
      </div>
    );
  }

  if (status === 'connecting' || !synced) {
    return (
      <div
        role="status"
        className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-2 px-2.5 py-1 text-xs font-medium text-content-muted"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
        <span>Connecting...</span>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2" role="status">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-success">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Synced</span>
      </span>
      <span className="hidden xl:inline text-[11px] text-content-muted">
        {isSaving ? 'Saving...' : 'All changes saved'}
      </span>
    </div>
  );
}

