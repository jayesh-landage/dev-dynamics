import { Spinner } from './Spinner.jsx';

const VARIANT_CLASSES = {
  primary:
    'bg-accent text-accent-contrast hover:bg-accent-hover active:bg-accent shadow-sm shadow-indigo-950/25 border border-accent/40',
  secondary:
    'bg-surface-2 text-content hover:bg-hover active:bg-active border border-border-strong',
  outline:
    'bg-transparent text-content hover:bg-hover active:bg-active border border-border-strong',
  ghost:
    'bg-transparent text-content-muted hover:bg-hover hover:text-content active:bg-active border border-transparent',
  danger:
    'bg-rose-600/90 text-white hover:bg-rose-500 active:bg-rose-700 border border-rose-500/40',
};

const SIZE_CLASSES = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

export function Button({
  children,
  type = 'button',
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled = false,
  leftIcon = null,
  rightIcon = null,
  className = '',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 ${
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary
      } ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${className}`}
      {...props}
    >
      {isLoading ? <Spinner size="sm" /> : leftIcon}
      <span>{children}</span>
      {!isLoading && rightIcon}
    </button>
  );
}
