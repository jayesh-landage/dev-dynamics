import { AlertTriangle, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import { Badge } from '../ui/Badge.jsx';

const STATUS_MAP = {
  queued: { label: 'Queued', variant: 'default', icon: Clock },
  running: { label: 'Running', variant: 'indigo', icon: Loader2, spin: true },
  completed: { label: 'Success', variant: 'emerald', icon: CheckCircle2 },
  failed: { label: 'Failed', variant: 'rose', icon: XCircle },
  timeout: { label: 'Timeout', variant: 'amber', icon: AlertTriangle },
  error: { label: 'Error', variant: 'rose', icon: AlertTriangle },
};

export function RunStatusBadge({ status = 'queued' }) {
  const cfg = STATUS_MAP[status] || STATUS_MAP.queued;
  const Icon = cfg.icon;

  return (
    <Badge variant={cfg.variant}>
      <Icon
        className={`h-3 w-3 ${cfg.spin ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{cfg.label}</span>
    </Badge>
  );
}

