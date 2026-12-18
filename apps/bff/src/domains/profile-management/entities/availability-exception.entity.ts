import {
  Entity,
  Column,
  Index,
} from 'typeorm';
import { BaseEntity } from '../../../common/base-entity';

@Entity('availability_exceptions')
@Index(['welperId', 'date'])
export class AvailabilityException extends BaseEntity {
  @Column({ name: 'welper_id', type: 'uuid' })
  welperId!: string;

  // `utc`: write the UTC calendar day (see toUtcDateOnly); hydrated as "YYYY-MM-DD".
  @Column({ type: 'date', utc: true })
  date!: Date;

  @Column({ name: 'end_date', type: 'date', nullable: true, utc: true })
  endDate!: Date | null;

  @Column({ name: 'start_time', type: 'time', nullable: true })
  startTime!: string | null;

  @Column({ name: 'end_time', type: 'time', nullable: true })
  endTime!: string | null;

  @Column({ type: 'boolean' })
  available!: boolean;

  @Column({ type: 'text', nullable: true })
  reason!: string | null;
}

