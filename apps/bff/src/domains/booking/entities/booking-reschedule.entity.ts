import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { BookingRequest } from './booking-request.entity';

@Entity('booking_reschedule_requests')
@Index('uq_booking_pending_move', ['bookingId'], { unique: true, where: "status='pending'" })
@Index('idx_booking_moves', ['bookingId', 'createdAt'])
export class BookingReschedule {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'booking_id', type: 'uuid' }) bookingId!: string;
  @ManyToOne(() => BookingRequest, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'booking_id' }) booking?: BookingRequest;
  // Null means the request was made before any authorization.
  @Column({ name: 'hold_payment_id', type: 'uuid', nullable: true }) holdPaymentId!: string | null;
  @Column({ name: 'requested_by', type: 'uuid' }) requestedBy!: string;
  @Column({ name: 'original_start', type: 'timestamptz' }) originalStart!: Date;
  @Column({ name: 'proposed_start', type: 'timestamptz' }) proposedStart!: Date;
  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status!: 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true }) resolvedAt!: Date | null;
}
