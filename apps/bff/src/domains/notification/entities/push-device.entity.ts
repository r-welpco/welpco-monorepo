import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base-entity';

export type PushPlatform = 'ios' | 'android';

/**
 * A mobile app install that can receive pushes (docs/mobile-phase-4-plan.md,
 * P-D2). One row per Expo push token; the token moves to whoever registered
 * it last (shared phone, sign-in as someone else).
 */
@Entity('push_devices')
@Index('IDX_push_devices_user', ['userId'])
@Index('UQ_push_devices_token', ['token'], { unique: true })
export class PushDevice extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ type: 'varchar', length: 255 })
  token!: string;

  @Column({ type: 'varchar', length: 16 })
  platform!: PushPlatform;

  @Column({ type: 'varchar', length: 8, nullable: true })
  locale!: string | null;

  @Column({ name: 'app_version', type: 'varchar', length: 32, nullable: true })
  appVersion!: string | null;

  @Column({ name: 'last_seen_at', type: 'timestamptz' })
  lastSeenAt!: Date;
}
