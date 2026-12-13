import { Column, Entity, Index, Unique } from 'typeorm';
import { BaseEntity } from '../../../common/base-entity';

/** One person has blocked another. Contact is then closed in both directions. */
@Entity('user_blocks')
@Unique(['blockerId', 'blockedId'])
@Index(['blockedId'])
export class UserBlock extends BaseEntity {
  @Column({ name: 'blocker_id', type: 'uuid' })
  blockerId!: string;

  @Column({ name: 'blocked_id', type: 'uuid' })
  blockedId!: string;
}
