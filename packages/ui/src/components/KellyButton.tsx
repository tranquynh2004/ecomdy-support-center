import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

export type KellyButtonVariant = 'primary' | 'secondary' | 'link';

interface CommonProps {
  variant?: KellyButtonVariant;
  loading?: boolean;
  loadingLabel?: string;
  fullWidth?: boolean;
  children: ReactNode;
}

type AsButton = CommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
type AsLink = CommonProps & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export type KellyButtonProps = AsButton | AsLink;

function buttonClassName(variant: KellyButtonVariant, fullWidth: boolean, className?: string) {
  return [
    'kelly-button',
    `kelly-button--${variant}`,
    fullWidth && 'kelly-button--full',
    className,
  ]
    .filter(Boolean)
    .join(' ');
}

export function KellyButton(props: KellyButtonProps) {
  if (props.href !== undefined) {
    const {
      href,
      variant = 'primary',
      loading = false,
      loadingLabel = 'Working…',
      fullWidth = false,
      children,
      className,
      ...linkProps
    } = props;

    return (
      <a
        {...linkProps}
        href={href}
        className={buttonClassName(variant, fullWidth, className)}
        aria-busy={loading || undefined}
      >
        {loading ? loadingLabel : children}
      </a>
    );
  }

  const {
    variant = 'primary',
    loading = false,
    loadingLabel = 'Working…',
    fullWidth = false,
    children,
    className,
    type = 'button',
    onClick,
    ...buttonProps
  } = props;

  return (
    <button
      {...buttonProps}
      type={type}
      className={buttonClassName(variant, fullWidth, className)}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={loading ? (event) => event.preventDefault() : onClick}
    >
      {loading ? loadingLabel : children}
    </button>
  );
}
