import type { ComponentProps, ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import s from './Textarea.module.scss';

type Props = ComponentProps<'textarea'> & {
  footer: ReactNode;
  error?: string;
};

export function Textarea({ error, footer, ...props }: Props) {
  const errorId = props.id + '-error';
  return (
    <div className={s.wrapper}>
      <div className={s.field} data-invalid={!!error}>
        <textarea
          {...props}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
        />
        <div className={s.footer}>{footer}</div>
      </div>
      {error && (
        <p className={s.error} role="alert" id={errorId}>
          <CircleAlert size={16} />
          {error}
        </p>
      )}
    </div>
  );
}
