const SIZE_CLASSES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
};

const DOT_SIZE_CLASSES = {
  xs: 'h-2 w-2',
  sm: 'h-2.5 w-2.5',
  md: 'h-3 w-3',
  lg: 'h-3.5 w-3.5',
};

export function Avatar({ name = '?', avatar = '', color = '#6366f1', size = 'sm', isOnline }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <span className="relative inline-flex shrink-0">
      <span
        className={`inline-flex items-center justify-center rounded-full font-semibold text-white ring-2 ring-app-bg ${
          SIZE_CLASSES[size] || SIZE_CLASSES.sm
        }`}
        style={{ backgroundColor: color || '#6366f1' }}
      >
        {avatar ? (
          <img src={avatar} alt={name} className="h-full w-full rounded-full object-cover" />
        ) : (
          initials || '?'
        )}
      </span>

      {typeof isOnline === 'boolean' && (
        <span
          title={isOnline ? 'Online' : 'Offline'}
          aria-label={isOnline ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 rounded-full ring-2 ring-surface ${
            DOT_SIZE_CLASSES[size] || DOT_SIZE_CLASSES.sm
          } ${isOnline ? 'bg-emerald-500' : 'bg-content-subtle'}`}
        />
      )}
    </span>
  );
}

