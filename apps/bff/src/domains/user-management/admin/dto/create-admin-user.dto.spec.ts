import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateAdminUserDto } from './create-admin-user.dto';

describe('CreateAdminUserDto', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const input = { email: 'operator@example.test', password: 'Example!123', currentPassword: 'Actor!123' };
  const validate = (data: object) =>
    pipe.transform(data, { type: 'body', metatype: CreateAdminUserDto });

  it('accepts the registration credentials without a public account type', async () => {
    await expect(validate(input)).resolves.toEqual(input);
  });

  it.each([{ password: 'abcdefgh' }, { email: 'invalid' }, { accountType: 'Customer' }, { currentPassword: '' }])(
    'rejects invalid credentials and unexpected fields (%j)',
    async (override) => {
      await expect(validate({ ...input, ...override })).rejects.toBeInstanceOf(BadRequestException);
    },
  );
});
