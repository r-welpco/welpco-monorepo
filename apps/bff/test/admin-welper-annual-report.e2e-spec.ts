import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Workbook } from 'exceljs';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { ServiceCategory } from '../src/domains/content-management/entities/service-category.entity';
import { WelperPayoutLedgerStatus } from '../src/domains/payment/entities/payout-ledger-status.enum';
import { WelperPayoutLedger } from '../src/domains/payment/entities/welper-payout-ledger.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * `GET /api/admin/reports/welper-annual/export` against the real schema. The
 * report is hand-written SQL over five tables, so only a real database shows
 * whether its table and column names are right; the unit spec mocks the query.
 */
describe('Admin annual Welper report (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const run = randomUUID().slice(0, 8);
  // A year with no other data in a test database, so the seeded line is easy to find.
  const YEAR = 2001;
  let admin: UserAccount;
  let customer: UserAccount;
  let welper: UserAccount;
  let categoryId: string;
  let offeringId: string;
  let bookingId: string;
  const http = () => request(app.getHttpServer());

  const exportReport = (user: UserAccount, year: string | number = YEAR) =>
    http()
      .get('/api/admin/reports/welper-annual/export')
      .query({ year })
      .set('Authorization', bearer(user));

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    admin = await seedUser(dataSource, AccountType.ADMIN, `e2e-ar-${run}`);
    customer = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-ar-${run}`);
    welper = await seedUser(dataSource, AccountType.WELPER, `e2e-ar-${run}`);
    const welperProfiles = dataSource.getRepository(WelperProfile);
    await welperProfiles.save(
      welperProfiles.create({ welperId: welper.id, firstName: 'Wren', lastName: `Report-${run}` }),
    );
    const categories = dataSource.getRepository(ServiceCategory);
    categoryId = (await categories.save(categories.create({ name: `E2E AR ${run}`, level: 1, isActive: true }))).id;
    const offerings = dataSource.getRepository(ServiceOffering);
    offeringId = (
      await offerings.save(
        offerings.create({
          welperId: welper.id,
          serviceCategoryId: categoryId,
          subcategoryIds: [],
          serviceDescription: 'e2e annual report offering',
          hourlyRate: 30,
          experienceYears: 1,
          active: true,
        }),
      )
    ).id;
    const bookings = dataSource.getRepository(BookingRequest);
    bookingId = (
      await bookings.save(
        bookings.create({
          customerId: customer.id,
          welperId: welper.id,
          serviceOfferingId: offeringId,
          status: BookingRequestStatus.COMPLETED,
          answers: {},
        }),
      )
    ).id;
    const ledger = dataSource.getRepository(WelperPayoutLedger);
    await ledger.save(
      ledger.create({
        bookingId,
        welperId: welper.id,
        customerId: customer.id,
        paymentReleasedAt: new Date(`${YEAR}-06-15T16:00:00Z`),
        customerSubtotalCents: 10000,
        discountCents: 0,
        customerTaxCents: 1300,
        customerTotalCents: 11300,
        welperGrossCents: 8500,
        welperRefundCents: 0,
        welperNetCents: 8500,
        platformGrossCents: 1500,
        status: WelperPayoutLedgerStatus.PENDING,
      }),
    );
  }, 30000);

  afterAll(async () => {
    try {
      if (!dataSource?.isInitialized) return;
      if (bookingId) {
        await dataSource.getRepository(WelperPayoutLedger).delete({ bookingId });
        await dataSource.getRepository(BookingRequest).delete(bookingId);
      }
      if (offeringId) await dataSource.getRepository(ServiceOffering).delete(offeringId);
      if (categoryId) await dataSource.getRepository(ServiceCategory).delete(categoryId);
      const userIds = [admin, customer, welper].filter(Boolean).map((u) => u.id);
      if (userIds.length) {
        await dataSource.query(
          "DELETE FROM admin_audit_logs WHERE action = 'admin.report.welper_annual.export' AND actor_user_id = ANY($1)",
          [userIds],
        );
        await dataSource.getRepository(WelperProfile).delete({ welperId: In(userIds) });
        await dataSource.getRepository(UserAccount).delete(userIds);
      }
    } finally {
      // Always close, or a failed cleanup leaves the run hanging.
      await app?.close();
    }
  });

  it('returns an Excel file with the welper and their released earnings', async () => {
    const res = await exportReport(admin).buffer(true).parse((response, done) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => done(null, Buffer.concat(chunks)));
    });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toContain(`welpco-welper-annual-${YEAR}.xlsx`);

    const workbook = new Workbook();
    await workbook.xlsx.load(res.body as Buffer);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['Read me', 'Welpers', 'Booking details']);

    const summary = workbook.getWorksheet('Welpers')!;
    const headers = (summary.getRow(1).values as unknown[]).slice(1);
    const column = (name: string) => headers.indexOf(name) + 1;
    let row: import('exceljs').Row | undefined;
    summary.eachRow((candidate) => {
      if (candidate.getCell(column('Welper ID')).value === welper.id) row = candidate;
    });
    expect(row).toBeDefined();
    expect(row!.getCell(column('Profile last name')).value).toBe(`Report-${run}`);
    expect(row!.getCell(column('Email')).value).toBe(welper.email);
    expect(row!.getCell(column('Included bookings')).value).toBe(1);
    expect(row!.getCell(column('Released gross CAD')).value).toBe(85);
    // Released but never transferred: nothing counts as paid out.
    expect(row!.getCell(column('Recorded transfers CAD before recoveries')).value).toBe(0);

    const details = workbook.getWorksheet('Booking details')!;
    const bookingIdsInFile: unknown[] = [];
    details.eachRow((candidate, n) => {
      if (n > 1) bookingIdsInFile.push(candidate.getCell(2).value);
    });
    expect(bookingIdsInFile).toContain(bookingId);
  });

  it('rejects a year it cannot report on', async () => {
    await exportReport(admin, 'abcd').expect(400);
    await exportReport(admin, 1999).expect(400);
    await exportReport(admin, new Date().getFullYear() + 1).expect(400);
  });

  it('is closed to non-admin accounts', async () => {
    await exportReport(customer).expect(403);
    await exportReport(welper).expect(403);
    await http().get('/api/admin/reports/welper-annual/export').query({ year: YEAR }).expect(401);
  });
});
