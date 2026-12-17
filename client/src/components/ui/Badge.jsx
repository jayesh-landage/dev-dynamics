const VARIANT_CLASSES = {
  default: 'border-border-strong bg-surface-2 text-content-muted',
  indigo: 'border-indigo-500/30 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  violet: 'border-violet-500/30 bg-violet-500/15 text-violet-700 dark:text-violet-300',
  emerald: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  amber: 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  rose: 'border-rose-500/30 bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

const SIZE_CLASSES = {
  sm: 'px-2 py-0.5 text-xs',
  md: 'px-2.5 py-1 text-xs',
};

export function Badge({ children, variant = 'default', size = 'sm', className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-medium ${
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.default
      } ${SIZE_CLASSES[size] || SIZE_CLASSES.sm} ${className}`}
    >
      {children}
    </span>
  );
}

