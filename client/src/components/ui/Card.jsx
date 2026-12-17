export function Card({ children, className = '' }) {
  return (
    <div
      className={`rounded-2xl border border-border-default bg-surface/90 p-6 shadow-xl shadow-black/10 dark:shadow-black/40 backdrop-blur-sm ${className}`}
    >
      {children}
    </div>
  );
}

