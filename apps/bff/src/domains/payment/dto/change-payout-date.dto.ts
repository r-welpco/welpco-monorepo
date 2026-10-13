import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class ChangePayoutDateDto {
  @ApiProperty({ description: 'Monday payout date in America/Toronto, YYYY-MM-DD' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'payoutDate must be YYYY-MM-DD' })
  payoutDate!: string;
}
