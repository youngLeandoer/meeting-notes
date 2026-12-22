import type { ReactNode } from 'react';
import s from './FormCard.module.scss';

interface Props {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  labelFor?: string;
}

export function FormCard({ title, icon, action, children, labelFor }: Props) {
  return (
    <section className={s.card} aria-label={title}>
      <div className={s.header}>
        <h2>
          <span className={s.icon}>{icon}</span>
          {labelFor ? <label htmlFor={labelFor}>{title}</label> : title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
