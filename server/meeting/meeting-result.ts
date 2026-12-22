import { z } from 'zod';
import type { MeetingNotes, Task } from '../../shared/meeting';

const value = z.string().trim().min(1);
export const resultSchema = z.object({
  summary: value,
  tasks: z.array(
    z.object({
      title: value,
      owner: value.nullable(),
      deadline: value.nullable(),
      evidence: value,
    }),
  ),
});

function normalize(text: string) {
  return text.toLowerCase().replace(/\s+/gu, ' ').trim();
}

function confirmed(field: string | null, quote: string) {
  if (!field) return null;
  // Например, «май» не должен подтверждаться словом «майский».
  const words = (value: string) => ' ' + value.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  const key = normalize(field);
  return quote.includes(key) && words(quote).includes(words(key)) ? field : null;
}

export function parseNotes(content: string, transcript: string): MeetingNotes {
  const { summary, tasks } = resultSchema.parse(JSON.parse(content));
  const source = normalize(transcript);
  return {
    summary,
    tasks: tasks.map(({ title, owner, deadline, evidence }) => {
      // При выделении отдельного поручения модель может заменить запятую точкой.
      const quote = normalize(evidence)
        .replace(/[.,!?;:…]+$/u, '')
        .trim();
      if (!quote || !source.includes(quote)) throw new Error('В расшифровке нет цитаты задачи');
      return verifyTask({ title, owner, deadline }, quote);
    }),
  };
}

export function verifyTask({ title, owner, deadline }: Task, source: string): Task {
  const quote = normalize(source);
  const person = confirmed(owner, quote);
  const due = confirmed(deadline, quote);

  // В одной цитате могут оказаться поручения разным людям с разными сроками.
  if (person && due && !quote.startsWith(normalize(person) + ':')) {
    const clauses = quote.split(/[.!?;]\s+|,\s+(?:а|но|и|зато)\s+/u);
    if (!clauses.some((part) => confirmed(person, part) && confirmed(due, part))) {
      return { title, owner: person, deadline: null };
    }
  }
  return { title, owner: person, deadline: due };
}
