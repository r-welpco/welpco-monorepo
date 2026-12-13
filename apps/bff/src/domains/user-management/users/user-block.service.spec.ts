import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AccountType, UserAccount } from '../entities/user-account.entity';
import { UserBlock } from '../entities/user-block.entity';
import { CustomerProfile } from '../../profile-management/entities/customer-profile.entity';
import { WelperProfile } from '../../profile-management/entities/welper-profile.entity';
import { UserBlockService } from './user-block.service';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function setup() {
  const repos = new Map<unknown, { find: jest.Mock; findOne: jest.Mock; delete: jest.Mock }>();
  const repo = (entity: unknown) => {
    if (!repos.has(entity)) {
      repos.set(entity, { find: jest.fn().mockResolvedValue([]), findOne: jest.fn(), delete: jest.fn() });
    }
    return repos.get(entity)!;
  };
  const insert = {
    insert: jest.fn().mockReturnThis(),
    into: jest.fn().mockReturnThis(),
    values: jest.fn().mockReturnThis(),
    orIgnore: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue(undefined),
  };
  const dataSource = { getRepository: jest.fn(repo), createQueryBuilder: jest.fn(() => insert) };
  return { service: new UserBlockService(dataSource as never), repo, insert };
}

describe('UserBlockService', () => {
  it('blocks another account once, however often it is asked', async () => {
    const { service, repo, insert } = setup();
    repo(UserAccount).findOne.mockResolvedValue({ id: OTHER, accountType: AccountType.CUSTOMER });

    await service.block(ME, OTHER);

    expect(insert.into).toHaveBeenCalledWith(UserBlock);
    expect(insert.values).toHaveBeenCalledWith({ blockerId: ME, blockedId: OTHER });
    expect(insert.orIgnore).toHaveBeenCalled();
  });

  it('refuses your own account, an admin and an unknown account', async () => {
    const { service, repo, insert } = setup();
    await expect(service.block(ME, ME)).rejects.toBeInstanceOf(BadRequestException);

    repo(UserAccount).findOne.mockResolvedValue({ id: OTHER, accountType: AccountType.ADMIN });
    await expect(service.block(ME, OTHER)).rejects.toBeInstanceOf(NotFoundException);

    repo(UserAccount).findOne.mockResolvedValue(null);
    await expect(service.block(ME, OTHER)).rejects.toBeInstanceOf(NotFoundException);
    expect(insert.execute).not.toHaveBeenCalled();
  });

  it('reports a block in either direction, and who made it', async () => {
    const { service, repo } = setup();
    expect(await service.stateBetween(ME, OTHER)).toEqual({ blocked: false, blockedByMe: false });

    repo(UserBlock).find.mockResolvedValue([{ blockerId: OTHER }]);
    expect(await service.stateBetween(ME, OTHER)).toEqual({ blocked: true, blockedByMe: false });

    repo(UserBlock).find.mockResolvedValue([{ blockerId: ME }]);
    expect(await service.stateBetween(ME, OTHER)).toEqual({ blocked: true, blockedByMe: true });
  });

  it('refuses contact with the same neutral answer whoever blocked', async () => {
    const { service, repo } = setup();
    await expect(service.assertNotBlocked(ME, OTHER)).resolves.toBeUndefined();

    repo(UserBlock).find.mockResolvedValue([{ blockerId: OTHER }]);
    const error = await service.assertNotBlocked(ME, OTHER).catch((e) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error.getResponse()).toEqual({ message: "You can't contact this person.", code: 'USER_BLOCKED' });
  });

  it('lists blocked people by short name, the welper profile first', async () => {
    const { service, repo } = setup();
    const blockedAt = new Date('2026-12-13T10:00:00Z');
    repo(UserBlock).find.mockResolvedValue([{ blockedId: OTHER, createdAt: blockedAt }]);
    repo(CustomerProfile).find.mockResolvedValue([{ customerId: OTHER, firstName: 'Old', lastName: 'Name' }]);
    repo(WelperProfile).find.mockResolvedValue([{ welperId: OTHER, firstName: 'Marie', lastName: 'tremblay' }]);

    expect(await service.listMine(ME)).toEqual([
      { userId: OTHER, name: 'Marie T.', blockedAt: blockedAt.toISOString() },
    ]);
  });
});
