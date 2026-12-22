import { useEffect, useState } from 'react';
import { CalendarDays, Check, CircleAlert, Copy, ListChecks, UserRound } from 'lucide-react';
import type { MeetingNotes } from '../../../../shared/meeting';
import { FormCard } from '../../components/Forms/FormCard';
import { Button } from '../../components/Blocks/Button/Button';
import s from './ResultPanel.module.scss';

const noTasks = 'На встрече задачи не обсуждали.';

function asText({ summary, tasks }: MeetingNotes) {
  const list = tasks.map(
    ({ title, owner, deadline }) =>
      '• ' + (owner ? owner + ' — ' : '') + title + (deadline ? ' (' + deadline + ')' : ''),
  );
  return ['Резюме встречи', summary, '', 'Задачи', list.join('\n') || noTasks].join('\n');
}

function CopyButton({ data }: { data: MeetingNotes }) {
  const [status, setStatus] = useState<'idle' | 'success' | 'failed'>('idle');
  useEffect(() => {
    if (status === 'idle') return;
    const timeout = setTimeout(() => setStatus('idle'), 2800);
    return () => clearTimeout(timeout);
  }, [status]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(asText(data));
      setStatus('success');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <Button
      mode="tertiary"
      size="md"
      leftIcon={status === 'success' ? <Check /> : <Copy />}
      onClick={copy}
      aria-live="polite"
    >
      {status === 'idle'
        ? 'Скопировать'
        : status === 'success'
          ? 'Скопировано'
          : 'Скопируйте вручную'}
    </Button>
  );
}

function Notes({ data, localLong }: { data: MeetingNotes; localLong: boolean }) {
  return (
    <div className={s.notes}>
      {localLong && (
        <p className={s.caution}>
          Локальная модель может ошибаться. Сверьте задачи и сроки с исходными репликами.
        </p>
      )}
      <h3>Резюме встречи</h3>
      <p>{data.summary}</p>
      <h3>
        Задачи<span className={s.count}>{data.tasks.length}</span>
      </h3>
      {data.tasks.length ? (
        <ol>
          {data.tasks.map(({ title, owner, deadline, source }, index) => (
            <li key={index}>
              <span className={s.index}>{index + 1}</span>
              <div>
                {title}
                {(owner || deadline) && (
                  <div className={s.tags}>
                    {owner && (
                      <span>
                        <UserRound size={14} />
                        {owner}
                      </span>
                    )}
                    {deadline && (
                      <span className={s.date}>
                        <CalendarDays size={14} />
                        {deadline}
                      </span>
                    )}
                  </div>
                )}
                {source && (
                  <details className={s.source}>
                    <summary>Исходная реплика</summary>
                    <p>{source}</p>
                  </details>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p>{noTasks}</p>
      )}
    </div>
  );
}

interface Props {
  data?: MeetingNotes;
  busy: boolean;
  longMeeting: boolean;
  error?: string;
}

export function ResultPanel({ data, busy, error, longMeeting }: Props) {
  return (
    <FormCard title="Результат" icon={<ListChecks />} action={data && <CopyButton data={data} />}>
      <div className={s.area} aria-live="polite" aria-atomic="true">
        {busy ? (
          <div className={s.state} role="status">
            <div className={s.wave} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
            <h3>Разбираем встречу</h3>
            <p>
              {longMeeting
                ? 'Проверяем решения и поручения по всей встрече. Это может занять несколько минут.'
                : 'Выделяем решения и задачи…'}
            </p>
          </div>
        ) : error ? (
          <div className={s.state} role="alert">
            <div className={s.alert}>
              <CircleAlert size={28} />
            </div>
            <h3>Не удалось подвести итоги</h3>
            <p>{error}</p>
          </div>
        ) : data ? (
          <Notes data={data} localLong={longMeeting} />
        ) : (
          <div className={s.state}>
            <img src="/notes.svg" alt="" width="243" height="162" />
            <h3>Здесь появятся итоги</h3>
            <p>Добавьте текст встречи и нажмите «Подвести итоги»</p>
          </div>
        )}
      </div>
    </FormCard>
  );
}
