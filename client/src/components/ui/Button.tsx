import { forwardRef, type ButtonHTMLAttributes } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'text';
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', fullWidth = false, className = '', type = 'button', disabled, children, ...props },
  ref,
) {
  const baseClasses =
    'inline-flex items-center justify-center rounded-control text-body font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 disabled:cursor-not-allowed';

  const variantClasses =
    variant === 'primary'
      ? 'min-h-[44px] bg-pine px-4 py-2.5 text-pine-foreground hover:opacity-95 focus-visible:ring-offset-surface disabled:opacity-60'
      : 'pl-0 pr-2 py-1 text-muted hover:text-ink focus-visible:ring-offset-paper disabled:opacity-50';

  const widthClass = fullWidth ? 'w-full' : '';

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={`${baseClasses} ${variantClasses} ${widthClass} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
});
