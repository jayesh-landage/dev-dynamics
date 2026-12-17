import { useEffect, useRef, useState } from 'react';

export function InlineNameInput({
  initialValue = '',
  placeholder = 'filename.js',
  onConfirm,
  onCancel,
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    const dotIndex = initialValue.lastIndexOf('.');
    if (dotIndex > 0) {
      input.setSelectionRange(0, dotIndex);
    } else {
      input.select();
    }
  }, [initialValue]);

  const commit = () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const trimmed = value.trim();
    if (!trimmed) {
      onCancel?.();
      return;
    }
    onConfirm?.(trimmed);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          submittedRef.current = true;
          onCancel?.();
        }
      }}
      onBlur={() => {
        if (!submittedRef.current) {
          submittedRef.current = true;
          onCancel?.();
        }
      }}
      className="h-6 w-full rounded border border-accent bg-surface px-1.5 text-xs text-content outline-none"
    />
  );
}

