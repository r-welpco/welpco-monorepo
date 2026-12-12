import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type BookingSeriesStatus = 'pending' | 'active' | 'ended' | 'declined';

export interface BookingSeriesSkippedDate {
  date: string;
  reason: 'unavailable' | 'conflict' | 'inactive' | 'payment';
}

/** What repeats in a recurring booking. Each visit is a BookingRequest with this series id. */
@Entity('booking_series')
export class BookingSeries {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'customer_id', type: 'uuid' })
  customerId!: string;

  @Index()
  @Column({ name: 'welper_id', type: 'uuid' })
  welperId!: string;

  @Column({ name: 'service_offering_id', type: 'uuid' })
  serviceOfferingId!: string;

  @Column({ name: 'first_booking_id', type: 'uuid', nullable: true })
  firstBookingId!: string | null;

  @Column({ type: 'jsonb', default: {} })
  answers!: Record<string, string | number | boolean>;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  /** 1 = every week, 2 = every two weeks. */
  @Column({ name: 'interval_weeks', type: 'smallint' })
  intervalWeeks!: number;

  @Column({ name: 'start_date', type: 'date' })
  startDate!: string;

  @Column({ name: 'start_time', type: 'time' })
  startTime!: string;

  @Column({ name: 'end_time', type: 'time' })
  endTime!: string;

  @Column({ name: 'duration_minutes', type: 'int' })
  durationMinutes!: number;

  @Column({ name: 'timezone_offset_minutes', type: 'int', nullable: true })
  timezoneOffsetMinutes!: number | null;

  @Column({ name: 'timezone_name', type: 'varchar', length: 64, nullable: true })
  timezoneName!: string | null;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate!: string | null;

  @Column({ name: 'max_visits', type: 'int', nullable: true })
  maxVisits!: number | null;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status!: BookingSeriesStatus;

  /** Dates the Welper left out when accepting. */
  @Column({ name: 'excluded_dates', type: 'jsonb', default: [] })
  excludedDates!: string[];

  /** Dates the generator could not book. */
  @Column({ name: 'skipped_dates', type: 'jsonb', default: [] })
  skippedDates!: BookingSeriesSkippedDate[];

  /** No visit is created after this date until the customer confirms again. */
  @Column({ name: 'confirmed_through', type: 'date' })
  confirmedThrough!: string;

  @Column({ name: 'confirm_reminder_sent_at', type: 'timestamptz', nullable: true })
  confirmReminderSentAt!: Date | null;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt!: Date | null;

  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })
  endedAt!: Date | null;

  /** customer, welper or system. */
  @Column({ name: 'ended_by', type: 'varchar', length: 16, nullable: true })
  endedBy!: string | null;

  @Column({ name: 'end_reason', type: 'varchar', length: 500, nullable: true })
  endReason!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
