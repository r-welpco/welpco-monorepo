import { Column, Entity, Index, VersionColumn } from 'typeorm';
import { BaseEntity } from '../../../common/base-entity';

@Entity('support_tickets')
@Index(['userId'])
@Index(['status'])
export class SupportTicket extends BaseEntity {
  @VersionColumn({ default: 1 })
  revision!: number;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ type: 'varchar', length: 255 })
  subject!: string;

  @Column({ type: 'varchar', length: 32, default: 'other' })
  category!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', length: 16, default: 'medium' })
  priority!: string;

  @Column({ type: 'varchar', length: 32, default: 'open' })
  status!: string;

  @Column({ name: 'assigned_to_user_id', type: 'uuid', nullable: true })
  assignedToUserId!: string | null;

  @Column({ name: 'internal_note', type: 'text', nullable: true })
  internalNote!: string | null;

  /** Set on a `user_report` ticket: the person the ticket is about. */
  @Column({ name: 'reported_user_id', type: 'uuid', nullable: true })
  reportedUserId!: string | null;

  /** Set on a `user_report` ticket made from a booking or its conversation. */
  @Column({ name: 'booking_id', type: 'uuid', nullable: true })
  bookingId!: string | null;
}
