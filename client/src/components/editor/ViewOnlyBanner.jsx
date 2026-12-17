import { Eye } from 'lucide-react';

export function ViewOnlyBanner() {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200"
    >
      <Eye className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <span>You have view-only access in this room. Editing is disabled.</span>
    </div>
  );
}

