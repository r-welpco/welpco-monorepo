import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { AccountType, UserAccount } from '../entities/user-account.entity';
import { UserBlock } from '../entities/user-block.entity';
import { CustomerProfile } from '../../profile-management/entities/customer-profile.entity';
import { WelperProfile } from '../../profile-management/entities/welper-profile.entity';

export const USER_BLOCKED = 'USER_BLOCKED';

export interface BlockedUser {
  userId: string;
  name: string;
  blockedAt: string;
}

export interface BlockState {
  /** Either person has blocked the other: contact is closed. */
  blocked: boolean;
  /** The viewer is the one who blocked, so the viewer can undo it. */
  blockedByMe: boolean;
}

/**
 * Blocks between two people. A block closes contact in both directions: no new
 * booking, no job application, no chat message. It never cancels a booking and
 * never moves money. The blocked person is not told; refusals read the same on
 * both sides.
 */
@Injectable()
export class UserBlockService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** The target must be another real, non-admin account. */
  async assertCanTarget(actorId: string, targetId: string): Promise<void> {
    if (actorId === targetId) {
      throw new BadRequestException('You cannot do this to your own account');
    }
    const target = await this.dataSource.getRepository(UserAccount).findOne({
      where: { id: targetId },
      select: { id: true, accountType: true },
    });
    if (!target || target.accountType === AccountType.ADMIN) {
      throw new NotFoundException('User not found');
    }
  }

  async block(blockerId: string, blockedId: string): Promise<void> {
    await this.assertCanTarget(blockerId, blockedId);
    await this.dataSource
      .createQueryBuilder()
      .insert()
      .into(UserBlock)
      .values({ blockerId, blockedId })
      .orIgnore()
      .execute();
  }

  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.dataSource.getRepository(UserBlock).delete({ blockerId, blockedId });
  }

  async listMine(blockerId: string): Promise<BlockedUser[]> {
    const blocks = await this.dataSource.getRepository(UserBlock).find({
      where: { blockerId },
      order: { createdAt: 'DESC' },
    });
    if (blocks.length === 0) return [];
    const ids = blocks.map((b) => b.blockedId);
    const [welpers, customers] = await Promise.all([
      this.dataSource.getRepository(WelperProfile).find({
        where: { welperId: In(ids) },
        select: { welperId: true, firstName: true, lastName: true },
      }),
      this.dataSource.getRepository(CustomerProfile).find({
        where: { customerId: In(ids) },
        select: { customerId: true, firstName: true, lastName: true },
      }),
    ]);
    const names = new Map<string, string>();
    for (const c of customers) names.set(c.customerId, shortName(c.firstName, c.lastName));
    for (const w of welpers) names.set(w.welperId, shortName(w.firstName, w.lastName));
    return blocks.map((b) => ({
      userId: b.blockedId,
      name: names.get(b.blockedId) ?? '',
      blockedAt: b.createdAt.toISOString(),
    }));
  }

  async stateBetween(viewerId: string, otherId: string): Promise<BlockState> {
    const rows = await this.dataSource.getRepository(UserBlock).find({
      where: [
        { blockerId: viewerId, blockedId: otherId },
        { blockerId: otherId, blockedId: viewerId },
      ],
      select: { blockerId: true },
    });
    return {
      blocked: rows.length > 0,
      blockedByMe: rows.some((r) => r.blockerId === viewerId),
    };
  }

  /** Refuses contact between two people when either has blocked the other. */
  async assertNotBlocked(userA: string, userB: string): Promise<void> {
    const { blocked } = await this.stateBetween(userA, userB);
    if (blocked) {
      throw new ForbiddenException({
        message: "You can't contact this person.",
        code: USER_BLOCKED,
      });
    }
  }
}

/** "Marie T." — first name and the initial of the last name. */
function shortName(firstName: string | null, lastName: string | null): string {
  const first = (firstName ?? '').trim();
  const initial = (lastName ?? '').trim().charAt(0);
  return initial ? `${first} ${initial.toUpperCase()}.`.trim() : first;
}
