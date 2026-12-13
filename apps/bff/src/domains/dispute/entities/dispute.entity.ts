import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base-entity';
import type { FilerType } from './filer-type.enum';
import type { DisputeStatus } from './dispute-status.enum';
import type { DisputeCategory } from './dispute-category.enum';

export interface EvidenceItem {
  type: 'file' | 'message';
  key?: string;
  id?: string;
}

@Entity('disputes')
@Index(['bookingId'])
@Index(['filerId'])
@Index(['status'])
export class Dispute extends BaseEntity {
  @Column({ name: 'booking_id', type: 'uuid' })
  bookingId!: string;

  @Column({ name: 'filer_id', type: 'uuid' })
  filerId!: string;

  @Column({ name: 'filer_type', type: 'varchar', length: 20 })
  filerType!: FilerType;

  @Column({ type: 'varchar', length: 32 })
  category!: DisputeCategory;

  @Column({ type: 'varchar', length: 255 })
  subject!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', length: 32, default: 'open' })
  status!: DisputeStatus;

  @Column({ type: 'jsonb', nullable: true })
  evidence!: EvidenceItem[] | null;

  /** The other party's answer: one message, sent once while the dispute is open. */
  @Column({ name: 'response_text', type: 'text', nullable: true })
  responseText!: string | null;

  @Column({ name: 'response_evidence', type: 'jsonb', nullable: true })
  responseEvidence!: EvidenceItem[] | null;

  @Column({ name: 'responded_at', type: 'timestamptz', nullable: true })
  respondedAt!: Date | null;
}
