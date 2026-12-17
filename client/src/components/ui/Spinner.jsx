import { Loader2 } from 'lucide-react';

const SIZE_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-8 w-8',
};

export function Spinner({ size = 'md', className = '', label = 'Loading' }) {
  return (
    <span role="status" aria-label={label} className={`inline-flex items-center justify-center ${className}`}>
      <Loader2 className={`${SIZE_CLASSES[size] || SIZE_CLASSES.md} animate-spin text-current`} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

