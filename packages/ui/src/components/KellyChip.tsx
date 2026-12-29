import type { ButtonHTMLAttributes } from 'react';

export interface KellyChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export function KellyChip({ selected, className, type = 'button', ...props }: KellyChipProps) {
  return (
    <button
      {...props}
      type={type}
      className={['kelly-chip', className].filter(Boolean).join(' ')}
      aria-pressed={selected}
    />
  );
}
