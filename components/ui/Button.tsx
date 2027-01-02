import type {ComponentPropsWithRef} from 'react';
import {cx} from './cx';
import {PendingLink, type PendingLinkProps} from './PendingLink';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger-ghost';
export type ButtonSize = 'md' | 'lg';

export function buttonClassName(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
  flush = false,
): string {
  return cx('ui-btn', `ui-btn--${variant}`, size === 'lg' && 'ui-btn--lg', flush && 'ui-btn--flush', className);
}

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  flush?: boolean;
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  flush = false,
  className,
  disabled,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName(variant, size, className, flush)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className="ui-spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export type LinkButtonProps = PendingLinkProps & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  flush?: boolean;
};

export function LinkButton({variant = 'primary', size = 'md', flush = false, className, ...rest}: LinkButtonProps) {
  return <PendingLink className={buttonClassName(variant, size, className, flush)} {...rest} />;
}
