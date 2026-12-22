import type { MeetingNotes, Mode } from '../../shared/meeting';

export abstract class MeetingService {
  abstract readonly mode: Mode;
  abstract summarize(text: string): Promise<MeetingNotes>;
}
