export function UnreadBadge({ count = 0 }) {
  if (!count || count <= 0) return null;

  return (
    <span
      aria-label={`${count} unread messages`}
      className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

