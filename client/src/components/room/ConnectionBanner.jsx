import { CheckCircle2, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export function ConnectionBanner({ socketStatus }) {
  const [visibleState, setVisibleState] = useState(null); // null | 'offline' | 'back_online'
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    let timer = null;

    if (socketStatus !== 'connected') {
      timer = setTimeout(() => {
        wasOfflineRef.current = true;
        setVisibleState('offline');
      }, 600);
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setVisibleState('back_online');
      timer = setTimeout(() => {
        setVisibleState(null);
      }, 2500);
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [socketStatus]);

  if (!visibleState) return null;

  if (visibleState === 'back_online') {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 bg-emerald-600 px-3 py-1 text-xs font-medium text-white"
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>Back online</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-600 px-3 py-1 text-xs font-medium text-white"
    >
      <WifiOff className="h-3.5 w-3.5" />
      <span>Reconnecting... Offline edits will sync when you reconnect.</span>
    </div>
  );
}
