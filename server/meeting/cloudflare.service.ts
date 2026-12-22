import { HttpException, Injectable } from '@nestjs/common';
import type { MeetingService } from './meeting.service';
import type { MeetingNotes } from '../../shared/meeting';
import { CloudflareError, cloudflareSummarize } from './cloudflare-client';

@Injectable()
export class CloudflareService implements MeetingService {
  readonly mode = 'cloudflare';

  async summarize(text: string): Promise<MeetingNotes> {
    try {
      return await cloudflareSummarize(
        text,
        process.env.CLOUDFLARE_API_TOKEN,
        process.env.CLOUDFLARE_ACCOUNT_ID,
      );
    } catch (error) {
      if (error instanceof CloudflareError) throw new HttpException(error.message, error.status);
      throw error;
    }
  }
}
