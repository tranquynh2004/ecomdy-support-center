import type { ButtonHTMLAttributes } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
}

/** Shared primitive. Import `@ecomdy/ui/tokens.css` and `@ecomdy/ui/styles.css` once in the app layout. */
export function Button({ variant = 'primary', className, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={['ecomdy-button', `ecomdy-button--${variant}`, className]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
}
