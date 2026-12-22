import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import s from './Button.module.scss';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  mode?: 'primary' | 'secondary' | 'tertiary';
  size?: 'lg' | 'md';
  stretched?: boolean;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
};

export function Button({
  mode = 'primary',
  size = 'lg',
  type = 'button',
  stretched,
  loading,
  disabled,
  leftIcon,
  rightIcon,
  children,
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={[s.button, s[mode], s[size], stretched && s.stretched, className]
        .filter(Boolean)
        .join(' ')}
      disabled={loading || disabled}
      aria-busy={loading}
    >
      {loading ? <LoaderCircle aria-hidden className={s.spinner} /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  );
}
