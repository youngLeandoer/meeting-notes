import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ClipboardPaste, FileText, LockKeyhole, RotateCw, Sparkles, Trash2 } from 'lucide-react';
import { EXAMPLE, MAX_LENGTH, LOCAL_PART_LENGTH } from '../../../../shared/meeting';
import { summarize, getMode } from '../../api/meeting.service';
import { Button } from '../../components/Blocks/Button/Button';
import { FormCard } from '../../components/Forms/FormCard';
import { Textarea } from '../../components/Forms/Textarea';
import { Header } from '../../components/Layout/Header';
import { ResultPanel } from './ResultPanel';
import s from './MeetingPage.module.scss';

const format = new Intl.NumberFormat('ru-RU');
const max = format.format(MAX_LENGTH);
const mac = /Mac|iPhone|iPad/.test(navigator.platform);

export function MeetingPage() {
  const {
    register,
    watch,
    setValue,
    setFocus,
    handleSubmit,
    formState: { errors },
  } = useForm({ defaultValues: { text: '' } });
  const {
    data: mode,
    isError: modeError,
    refetch,
  } = useQuery({
    queryKey: ['mode'],
    queryFn: getMode,
    staleTime: Infinity,
    retry: 1,
    networkMode: 'always',
  });
  const text = watch('text');
  const length = Array.from(text).length;
  const [pasteError, setPasteError] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const result = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const busy = useRef(false);
  const { data, error, mutate, isPending, reset } = useMutation({
    mutationFn: (text: string) => {
      if (!mode) throw new Error('Нет связи с сервером.');
      return summarize(text, mode, confirmed);
    },
    networkMode: 'always',
    retry: false,
    gcTime: 0,
    onSettled: () => {
      busy.current = false;
      requestAnimationFrame(() => {
        if (window.matchMedia('(max-width: 820px)').matches) {
          result.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
        }
      });
    },
  });

  function changed() {
    setPasteError(false);
    setConfirmed(false);
    if (data || error) reset();
  }
  function replace(value: string) {
    changed();
    setValue('text', value, { shouldValidate: !!value || !!errors.text });
    if (!value) setFocus('text');
    const field = form.current?.querySelector('textarea');
    if (field) {
      field.setSelectionRange(0, 0);
      field.scrollTop = 0;
    }
  }
  async function paste() {
    try {
      const value = await navigator.clipboard.readText();
      if (form.current?.querySelector('textarea')?.value) return;
      if (!busy.current && value) replace(value);
      else setPasteError(!busy.current);
    } catch {
      setPasteError(true);
    }
  }
  const submit = handleSubmit(({ text }) => {
    if (busy.current || !mode || (mode === 'freeinference' && !confirmed)) return;
    busy.current = true;
    setPasteError(false);
    mutate(text.trim());
  });

  return (
    <>
      <Header mode={mode} />
      <main className={s.main}>
        <h1>Итоги встречи</h1>
        <p className={s.lead}>
          Вставьте расшифровку, чтобы получить краткое резюме и список задач.
        </p>
        <div className={s.workspace}>
          <FormCard
            title="Текст встречи"
            labelFor="transcript"
            icon={<FileText />}
            action={
              !text.trim() && (
                <Button size="md" mode="secondary" onClick={() => replace(EXAMPLE)}>
                  Вставить пример
                </Button>
              )
            }
          >
            <form ref={form} onSubmit={submit} className={s.form}>
              <Textarea
                id="transcript"
                readOnly={isPending}
                {...register('text', {
                  validate: (value) =>
                    !value.trim()
                      ? 'Введите текст встречи, чтобы подвести итоги.'
                      : Array.from(value).length > MAX_LENGTH
                        ? 'Сократите текст до ' + max + ' символов.'
                        : true,
                  onChange: changed,
                })}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (!isPending) e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Вставьте текст встречи сюда…"
                error={
                  errors.text?.message ||
                  (pasteError
                    ? 'Вставьте текст вручную с помощью ' + (mac ? '⌘ + V' : 'Ctrl + V') + '.'
                    : undefined)
                }
                footer={
                  <>
                    {text ? (
                      <Button
                        mode="tertiary"
                        size="md"
                        leftIcon={<Trash2 />}
                        disabled={isPending}
                        onClick={() => replace('')}
                      >
                        Очистить
                      </Button>
                    ) : (
                      <Button
                        mode="tertiary"
                        size="md"
                        leftIcon={<ClipboardPaste />}
                        onClick={paste}
                      >
                        Из буфера
                      </Button>
                    )}
                    <span className={length > MAX_LENGTH ? s.over : undefined}>
                      {format.format(length)} / {max}
                    </span>
                  </>
                }
              />
              {mode === 'freeinference' && (
                <label className={s.consent}>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={isPending}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  <span>
                    Подтверждаю, что текст вымышленный или обезличенный. FreeInference может
                    сохранять запросы для исследований; не вводите личные и конфиденциальные данные.
                  </span>
                </label>
              )}
              <Button
                type="submit"
                className={s.submit}
                stretched
                loading={isPending}
                disabled={!mode || (mode === 'freeinference' && !confirmed)}
                leftIcon={error ? <RotateCw /> : <Sparkles />}
                rightIcon={<kbd aria-hidden="true">{mac ? '⌘' : 'Ctrl'} ↵</kbd>}
              >
                {isPending ? 'Подводим итоги…' : error ? 'Повторить' : 'Подвести итоги'}
              </Button>
            </form>
          </FormCard>
          <div className={s.result} ref={result}>
            <ResultPanel
              data={data}
              busy={isPending}
              longMeeting={mode === 'ollama' && text.trim().length > LOCAL_PART_LENGTH}
              error={error?.message}
            />
          </div>
        </div>
        <p className={s.privacy}>
          <LockKeyhole size={15} />
          {mode === 'demo' && 'Демо работает на встроенном примере без обращения к модели.'}
          {mode === 'deepseek' && 'Текст передаётся DeepSeek. Приложение не сохраняет расшифровку.'}
          {mode === 'cloudflare' &&
            'Текст передаётся OpenAI GPT-OSS-120B через Cloudflare. Приложение не сохраняет расшифровку.'}
          {mode === 'groq' &&
            'Текст передаётся OpenAI GPT-OSS-120B через Groq. Приложение не сохраняет расшифровку.'}
          {mode === 'freeinference' &&
            'DeepSeek V4 Flash через FreeInference. Только тестовые данные.'}
          {mode === 'ollama' && 'DeepSeek R1 8B в Ollama обрабатывает текст на этом компьютере.'}
          {!mode && !modeError && 'Подключаемся к серверу…'}
          {modeError && (
            <>
              Сервер недоступен.{' '}
              <Button mode="secondary" size="md" onClick={() => void refetch()}>
                Повторить подключение
              </Button>
            </>
          )}
        </p>
      </main>
    </>
  );
}
