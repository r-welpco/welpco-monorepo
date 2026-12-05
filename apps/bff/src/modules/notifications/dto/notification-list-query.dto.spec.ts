import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { NotificationListQueryDto } from './notification-list-query.dto';

describe('NotificationListQueryDto', () => {
  const parse = (query: Record<string, string>) => plainToInstance(NotificationListQueryDto, query);

  it('reads isRead=false as false', () => {
    const dto = parse({ isRead: 'false' });
    expect(dto.isRead).toBe(false);
    expect(validateSync(dto)).toHaveLength(0);
  });

  it('reads isRead=true as true', () => {
    expect(parse({ isRead: 'true' }).isRead).toBe(true);
  });

  it('leaves isRead unset when absent', () => {
    const dto = parse({});
    expect(dto.isRead).toBeUndefined();
    expect(validateSync(dto)).toHaveLength(0);
  });

  it('rejects other values', () => {
    expect(validateSync(parse({ isRead: 'maybe' }))).toHaveLength(1);
  });
});
