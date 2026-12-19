import Link from 'next/link';
import type {ButtonHTMLAttributes, ComponentProps, Ref} from 'react';
import {cx} from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger-ghost';
export type ButtonSize = 'md' | 'lg';

export function buttonClassName(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string): string {
  return cx('ui-btn', `ui-btn--${variant}`, size === 'lg' && 'ui-btn--lg', className);
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
};

export function Button({variant = 'primary', size = 'md', loading = false, className, disabled, type = 'button', children, ...rest}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className="ui-spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export type LinkButtonProps = ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function LinkButton({variant = 'primary', size = 'md', className, ...rest}: LinkButtonProps) {
  return <Link className={buttonClassName(variant, size, className)} {...rest} />;
}
