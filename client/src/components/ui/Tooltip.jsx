import { useId, useState } from 'react';

export function Tooltip({ content, children, position = 'top' }) {
  const [visible, setVisible] = useState(false);
  const tooltipId = useId();

  if (!content) return children;

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      aria-describedby={visible ? tooltipId : undefined}
    >
      {children}
      {visible && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-lg border border-border-strong bg-elevated px-2.5 py-1 text-xs font-medium text-content shadow-lg ${
            position === 'bottom'
              ? 'left-1/2 top-full mt-2 -translate-x-1/2'
              : 'bottom-full left-1/2 mb-2 -translate-x-1/2'
          }`}
        >
          {content}
        </span>
      )}
    </span>
  );
}

