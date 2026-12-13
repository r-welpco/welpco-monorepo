import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { S3UrlPresignerService } from '../src/clients/s3';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { PushDevice } from '../src/domains/notification/entities/push-device.entity';
import { CustomerProfile } from '../src/domains/profile-management/entities/customer-profile.entity';
import { AccountStatus, AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import {
  AccountDeletionService,
  DELETION_GRACE_DAYS,
  erasedEmailFor,
} from '../src/domains/user-management/users/account-deletion.service';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * Account deletion against the real app and database: refused while a booking
 * is open, deactivated at once, erased when the wait is over, and the email is
 * then free for a new account. The booking itself must survive.
 */
describe('Account deletion (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let deletion: AccountDeletionService;
  let deletePrefix: jest.SpyInstance;
  const userIds: string[] = [];
  const bookingIds: string[] = [];
  const DAY_MS = 24 * 60 * 60 * 1000;

  const stored = (id: string) => dataSource.getRepository(UserAccount).findOneByOrFail({ id });
  const deleteMe = (user: UserAccount) =>
    request(app.getHttpServer()).delete('/api/users/me').set('Authorization', bearer(user));

  const customerWithData = async (): Promise<UserAccount> => {
    const user = await seedUser(dataSource, AccountType.CUSTOMER, 'e2e-del');
    userIds.push(user.id);
    await dataSource.getRepository(CustomerProfile).save(
      dataSource.getRepository(CustomerProfile).create({
        customerId: user.id,
        firstName: 'Ada',
        lastName: 'Lovelace',
        phoneNumber: { countryCode: '+1', number: '5145550100' } as never,
        address: { street: '1 Main St', city: 'Montreal' } as never,
        profilePhotoUrl: 'https://example.test/ada.jpg',
      }),
    );
    await dataSource.getRepository(PushDevice).save(
      dataSource.getRepository(PushDevice).create({
        userId: user.id,
        token: `ExponentPushToken[${randomUUID()}]`,
        platform: 'ios',
        lastSeenAt: new Date(),
      }),
    );
    return user;
  };

  const bookingFor = async (customer: UserAccount, status: BookingRequestStatus): Promise<BookingRequest> => {
    const welper = await seedUser(dataSource, AccountType.WELPER, 'e2e-del-w');
    userIds.push(welper.id);
    const repo = dataSource.getRepository(BookingRequest);
    const booking = await repo.save(
      repo.create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: randomUUID(),
        status,
        answers: {},
      }),
    );
    bookingIds.push(booking.id);
    return booking;
  };

  beforeAll(async () => {
    // No stored file is touched by the test run.
    deletePrefix = jest.spyOn(S3UrlPresignerService.prototype, 'deletePrefix').mockResolvedValue(0);
    ({ app, dataSource } = await createE2EApp());
    deletion = app.get(AccountDeletionService);
  });

  afterAll(async () => {
    if (bookingIds.length) await dataSource.getRepository(BookingRequest).delete(bookingIds);
    if (userIds.length) {
      await dataSource.getRepository(CustomerProfile).delete({ customerId: In(userIds) });
      await dataSource.getRepository(UserAccount).delete({ id: In(userIds) });
    }
    await app.close();
    deletePrefix.mockRestore();
  });

  it('refuses while a booking is open and says what is in the way', async () => {
    const user = await customerWithData();
    await bookingFor(user, BookingRequestStatus.ACCEPTED);

    const response = await deleteMe(user);

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'ACCOUNT_DELETION_BLOCKED', blockers: ['active_bookings'] });
    expect(await stored(user.id)).toMatchObject({ status: AccountStatus.ACTIVE, email: user.email });
  });

  it('deactivates at once, erases after the wait, keeps the booking and frees the email', async () => {
    const user = await customerWithData();
    const booking = await bookingFor(user, BookingRequestStatus.PAYMENT_RELEASED);

    const response = await deleteMe(user);

    expect(response.status).toBe(200);
    expect(new Date(response.body.eraseAfter).getTime()).toBeGreaterThan(Date.now() + (DELETION_GRACE_DAYS - 1) * DAY_MS);
    expect(await stored(user.id)).toMatchObject({
      status: AccountStatus.DEACTIVATED,
      email: user.email,
      statusChangeReasonCode: 'user_requested',
      statusChangedByAdminId: null,
    });
    expect(await dataSource.getRepository(PushDevice).countBy({ userId: user.id })).toBe(0);
    // The old session is dead.
    await request(app.getHttpServer()).get('/api/users/me').set('Authorization', bearer(user)).expect(401);

    // Inside the wait nothing is erased.
    await deletion.eraseDue(new Date(Date.now() + (DELETION_GRACE_DAYS - 1) * DAY_MS));
    expect(await stored(user.id)).toMatchObject({ email: user.email });
    expect(await dataSource.getRepository(CustomerProfile).findOneByOrFail({ customerId: user.id })).toMatchObject({
      firstName: 'Ada',
    });

    // After the wait the personal data goes.
    await deletion.eraseDue(new Date(Date.now() + (DELETION_GRACE_DAYS + 1) * DAY_MS));

    expect(await stored(user.id)).toMatchObject({
      status: AccountStatus.DEACTIVATED,
      email: erasedEmailFor(user.id),
      passwordHash: 'erased',
      statusChangeReasonCode: 'data_erased',
    });
    expect(await dataSource.getRepository(CustomerProfile).findOneByOrFail({ customerId: user.id })).toMatchObject({
      firstName: 'Deleted',
      lastName: 'user',
      phoneNumber: null,
      address: null,
      profilePhotoUrl: null,
    });
    expect(await dataSource.getRepository(BookingRequest).findOneByOrFail({ id: booking.id })).toMatchObject({
      customerId: user.id,
      status: BookingRequestStatus.PAYMENT_RELEASED,
    });
    expect(deletePrefix).toHaveBeenCalledWith(`profiles/${user.id}/`);

    // A second run leaves the erased account alone.
    deletePrefix.mockClear();
    await deletion.eraseDue(new Date(Date.now() + (DELETION_GRACE_DAYS + 2) * DAY_MS));
    expect(deletePrefix).not.toHaveBeenCalledWith(`profiles/${user.id}/`);

    // The address can sign up again.
    const again = await dataSource.getRepository(UserAccount).save(
      dataSource.getRepository(UserAccount).create({
        email: user.email,
        passwordHash: 'x',
        accountType: AccountType.CUSTOMER,
        status: AccountStatus.PENDING,
      }),
    );
    userIds.push(again.id);
    expect(again.id).not.toBe(user.id);
  });

  it('skips an account that support restored during the wait', async () => {
    const user = await customerWithData();
    await deleteMe(user).expect(200);

    // What the admin "set to Active" action writes.
    await dataSource.getRepository(UserAccount).update(
      { id: user.id },
      { status: AccountStatus.ACTIVE, statusChangeReasonCode: null, statusChangeReasonDetail: null },
    );
    await deletion.eraseDue(new Date(Date.now() + (DELETION_GRACE_DAYS + 1) * DAY_MS));

    expect(await stored(user.id)).toMatchObject({ status: AccountStatus.ACTIVE, email: user.email });
  });
});
