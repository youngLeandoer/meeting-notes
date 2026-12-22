import { useRef } from 'react';
import { CircleHelp, X } from 'lucide-react';
import { Button } from '../Blocks/Button/Button';
import s from './Header.module.scss';

import type { Mode } from '../../../../shared/meeting';

export function Header({ mode }: { mode?: Mode }) {
  const demo = mode === 'demo';
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <header className={s.header}>
      <div className={s.bar}>
        <div className={s.brand}>
          <img width="34" height="34" src="/mark.svg" alt="" />
          Реплика
          {demo && <span className={s.badge}>Демо</span>}
          {mode === 'ollama' && <span className={s.badge}>Локально</span>}
        </div>
        <Button
          size="md"
          mode="tertiary"
          leftIcon={<CircleHelp />}
          aria-label="Как это работает"
          onClick={() => dialog.current?.showModal()}
        >
          <span className={s.help}>Как это работает</span>
        </Button>
      </div>
      <dialog
        ref={dialog}
        className={s.dialog}
        aria-labelledby="help-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className={s.body}>
          <div className={s.bar}>
            <h2 id="help-title">Как это работает</h2>
            <Button
              mode="tertiary"
              size="md"
              aria-label="Закрыть"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </Button>
          </div>
          {demo && (
            <p className={s.notice}>
              В режиме демо работает только встроенный пример. Ответ подготовлен заранее, запросов к
              модели нет.
            </p>
          )}
          <ol>
            <li>
              Вставьте расшифровку встречи или нажмите «Вставить пример». Сохраните имена перед
              репликами, чтобы было понятно, кто взял задачу.
            </li>
            <li>
              Нажмите «Подвести итоги».{' '}
              {mode === 'ollama' &&
                'Текст обработает DeepSeek R1 8B в Ollama на вашем компьютере. Первый запуск может занять больше времени.'}
              {mode === 'deepseek' && 'Сервер передаст текст облачной модели DeepSeek V4 Pro.'}
              {mode === 'cloudflare' &&
                'Сервер передаст текст модели OpenAI GPT-OSS-120B через Cloudflare.'}
              {mode === 'groq' && 'Сервер передаст текст модели OpenAI GPT-OSS-120B через Groq.'}
              {mode === 'freeinference' &&
                'Сервер использует DeepSeek V4 Flash через бесплатный исследовательский сервис FreeInference. Не отправляйте реальные конфиденциальные встречи.'}
            </li>
            <li>
              Сверьте резюме и поручения с текстом. Если исполнитель или срок не указаны, в задаче
              останется только известная информация.
            </li>
          </ol>
          <p>Приложение не хранит историю. Скопируйте нужные итоги до закрытия страницы.</p>
        </div>
      </dialog>
    </header>
  );
}
