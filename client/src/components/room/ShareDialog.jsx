import { Check, Copy, Link2 } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';

export function ShareDialog({ isOpen, onClose, roomId, roomName }) {
  const [copiedField, setCopiedField] = useState(null);

  const clientOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const inviteLink = `${clientOrigin}/join/${roomId}`;

  const copyValue = async (value, field) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      toast.success(field === 'link' ? 'Invite link copied' : 'Room code copied');
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      toast.error('Failed to copy to clipboard');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Share room"
      description={`Invite collaborators to "${roomName}" using the link or room code below.`}
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-content-muted">
            Invite Link
          </label>
          <div className="flex items-center gap-2">
            <div className="flex min-h-[44px] flex-1 items-center gap-2 overflow-hidden rounded-xl border border-border-default bg-app-bg px-3 text-sm text-content-muted">
              <Link2 className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span className="truncate font-mono text-xs">{inviteLink}</span>
            </div>
            <Button
              type="button"
              variant="primary"
              onClick={() => copyValue(inviteLink, 'link')}
              aria-label="Copy invite link"
            >
              {copiedField === 'link' ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copiedField === 'link' ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-content-muted">
            Room Code
          </label>
          <div className="flex items-center gap-2">
            <div className="flex min-h-[44px] flex-1 items-center rounded-xl border border-border-default bg-app-bg px-3.5 font-mono text-base font-semibold tracking-widest text-content">
              {roomId}
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => copyValue(roomId, 'code')}
              aria-label="Copy room code"
            >
              {copiedField === 'code' ? (
                <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copiedField === 'code' ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

