import { IsString, Matches, MaxLength } from 'class-validator';
import { MAX_LENGTH } from '../../shared/meeting';

export class MeetingDto {
  @IsString()
  @Matches(/\S/u)
  @MaxLength(MAX_LENGTH)
  text!: string;
}
