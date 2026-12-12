export function Btn({
  children,
  variant = 'default',
  size = 'sm',
  onClick,
  disabled,
  className = '',
  'aria-describedby': ariaDescribedBy,
}: {
  children: React.ReactNode;
  variant?: 'default' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'xs' | 'md';
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  'aria-describedby'?: string;
}) {
  const base =
    'inline-flex items-center gap-1.5 font-semibold rounded-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer';
  const sz =
    size === 'xs'
      ? 'text-xs px-2.5 py-1'
      : size === 'md'
        ? 'text-sm px-4 py-2'
        : 'text-xs px-3.5 py-1.5';
  const v = {
    default: 'bg-slate-900 text-white hover:bg-slate-800',
    ghost: 'text-slate-600 hover:text-slate-900 hover:bg-slate-100',
    danger: 'bg-white text-red-600 hover:bg-red-50 border border-slate-200',
    outline: 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200',
  }[variant];
  return (
    <button
      type="button"
      className={`${base} ${sz} ${v} ${className}`}
      onClick={onClick}
      disabled={disabled}
      aria-describedby={ariaDescribedBy}
    >
      {children}
    </button>
  );
}
