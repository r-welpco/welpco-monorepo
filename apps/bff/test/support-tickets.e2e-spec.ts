import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { SupportTicket } from '../src/domains/dispute/entities/support-ticket.entity';
import { AdminAuditLog } from '../src/domains/user-management/admin/admin-audit-log.entity';
import { Notification, NotificationCategory, NotificationPreference } from '../src/domains/notification/entities';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

describe('Support inbox', () => {
  let app: INestApplication;
  let db: DataSource;
  let staff: UserAccount, requester: UserAccount, reported: UserAccount;
  const http = () => request(app.getHttpServer());
  const auth = (user: UserAccount) => ({ Authorization: bearer(user) });
  const base = '/api/admin/support-tickets';
  const open = async () => db.getRepository(SupportTicket).save({
    userId: requester.id, reportedUserId: reported.id, subject: 'Issue with booking',
    category: 'user_report', status: 'open', priority: 'high',
  });

  beforeAll(async () => {
    ({ app, dataSource: db } = await createE2EApp());
    staff = await seedUser(db, AccountType.ADMIN);
    requester = await seedUser(db, AccountType.CUSTOMER);
    reported = await seedUser(db, AccountType.WELPER);
  });

  afterAll(async () => {
    if (db && requester && staff && reported) {
      await db.getRepository(AdminAuditLog).delete({ actorUserId: staff.id });
      await db.getRepository(Notification).delete({ userId: requester.id });
      await db.getRepository(NotificationPreference).delete({ userId: requester.id });
      await db.getRepository(SupportTicket).delete({ userId: requester.id });
      await db.getRepository(UserAccount).delete({ id: In([staff.id, requester.id, reported.id]) });
    }
    await app?.close();
  });

  it('keeps notes and assignment private, scopes search and protects concurrent triage', async () => {
    const ticket = await open();
    const path = base + '/' + ticket.id;
    await http().get(path).set(auth(requester)).expect(403);
    await http().patch(path).set(auth(staff)).send({ status: 'closed' }).expect(400);
    await http().patch(path).set(auth(staff)).send({ expectedRevision: 1, assignedToUserId: requester.id }).expect(400);
    const matches = await http().get(base).set(auth(staff))
      .query({ owner: 'unassigned', status: 'active', priority: 'high', search: requester.email }).expect(200);
    expect(matches.body.data[0]).toMatchObject({ id: ticket.id, requesterEmail: requester.email, reportedEmail: reported.email });
    const writes = await Promise.all(['First', 'Second'].map(internalNote => http().patch(path).set(auth(staff))
      .send({ expectedRevision: 1, status: 'in_progress', assignedToUserId: staff.id, internalNote })));
    expect(writes.map(response => response.status).sort()).toEqual([200, 409]);
    const owned = await http().get(base).set(auth(staff)).query({ owner: 'mine', search: '#' + ticket.id.slice(0, 8) }).expect(200);
    expect(owned.body.data[0]).toMatchObject({ id: ticket.id, revision: 2, assigneeEmail: staff.email });
    expect(owned.body.data[0]).not.toHaveProperty('internalNote');
    const mine = await http().get('/api/support-tickets').set(auth(requester)).expect(200);
    for (const field of ['assignedToUserId', 'internalNote', 'reportedUserId', 'agents', 'revision']) {
      expect(mine.body.data[0]).not.toHaveProperty(field);
    }
    const history = await http().get('/api/admin/audit-logs').query({ ticketId: ticket.id }).set(auth(staff)).expect(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].metadata.changes.internalNote).toBe('[updated]');
  });

  it('sends once to the requester, keeps a public copy without staff data and never logs the text', async () => {
    const ticket = await open();
    const path = base + '/' + ticket.id + '/replies';
    const body = 'Thanks for letting us know.';
    await http().post(path).set(auth(staff)).send({ expectedRevision: 1, body, userId: reported.id }).expect(400);
    const send = () => http().post(path).set(auth(staff)).send({ expectedRevision: 1, body });
    const result = await send().expect(201);
    expect(result.body.revision).toBe(2);
    await send().expect(409);
    const notices = await db.getRepository(Notification).findBy({ body, userId: In([requester.id, reported.id]) });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ userId: requester.id, channel: 'in_app' });
    const mine = await http().get('/api/support-tickets').set(auth(requester)).expect(200);
    const item = mine.body.data.find((row: { id: string }) => row.id === ticket.id);
    expect(item.replies).toEqual([{ body, createdAt: expect.any(String) }]);
    const history = await http().get('/api/admin/audit-logs').query({ ticketId: ticket.id }).set(auth(staff)).expect(200);
    expect(history.body.data).toHaveLength(1);
    expect(JSON.stringify(history.body)).not.toContain(body);
    await http().patch(base + '/' + ticket.id).set(auth(staff)).send({ expectedRevision: 2, status: 'closed' }).expect(200);
    await http().post(path).set(auth(staff)).send({ expectedRevision: 3, body }).expect(400);
  });

  it('respects in-app preferences and does not record an unsent reply', async () => {
    const ticket = await open();
    await db.getRepository(NotificationPreference).save({
      userId: requester.id, category: NotificationCategory.SYSTEM, inAppEnabled: false,
    });
    const path = base + '/' + ticket.id;
    await http().post(path + '/replies').set(auth(staff)).send({ expectedRevision: 1, body: 'Sample' }).expect(400);
    const result = await http().get(path).set(auth(staff)).expect(200);
    expect(result.body).toMatchObject({ revision: 1, replies: [] });
  });
});
