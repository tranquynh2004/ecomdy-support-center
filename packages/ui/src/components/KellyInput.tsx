import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface KellyInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export const KellyInput = forwardRef<HTMLInputElement, KellyInputProps>(function KellyInput(
  { label, hint, error, id, className, ...inputProps },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  const message = error ?? hint;

  return (
    <div className={['kelly-input', className].filter(Boolean).join(' ')}>
      <label className="kelly-input__label" htmlFor={inputId}>
        {label}
      </label>
      <input
        {...inputProps}
        ref={ref}
        id={inputId}
        className={[
          'kelly-input__field',
          error && 'kelly-input__field--invalid',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
      />
      {message && (
        <p
          id={messageId}
          className={error ? 'kelly-input__error' : 'kelly-input__hint'}
          role={error ? 'alert' : undefined}
        >
          {error && (
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5v5M12 16h.01" />
            </svg>
          )}
          {message}
        </p>
      )}
    </div>
  );
});
