import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { SupportTicket } from './entities/support-ticket.entity';
import { CreateSupportTicketDto } from './dto/create-support-ticket.dto';
import { SupportTicketResponseDto } from './dto/support-ticket-response.dto';
import { ReplyToTicketDto, UpdateSupportTicketAdminDto } from './dto/update-support-ticket-admin.dto';
import { AdminTicketQueryDto } from './dto/admin-ticket-query.dto';
import { SupportTicketReply } from './entities/support-ticket-reply.entity';
import { AdminAuditLog } from '../user-management/admin/admin-audit-log.entity';
import { NotificationService } from '../notification/notification.service';
import { NotificationChannel, NotificationCategory } from '../notification/entities';
import { UserAccount, AccountType, AccountStatus } from '../user-management/entities/user-account.entity';
import { BookingRequest } from '../booking/entities/booking-request.entity';
import { ReportUserDto, USER_REPORT_CATEGORY, USER_REPORT_REASON_LABELS } from './dto/report-user.dto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class SupportTicketService {
  constructor(
    @InjectRepository(SupportTicket)
    private readonly ticketRepo: Repository<SupportTicket>,
    private readonly notifications: NotificationService,
  ) {}

  private toDto(t: SupportTicket): SupportTicketResponseDto {
    return {
      id: t.id,
      userId: t.userId,
      subject: t.subject,
      category: t.category,
      description: t.description ?? undefined,
      priority: t.priority,
      status: t.status,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  }

  async create(userId: string, dto: CreateSupportTicketDto): Promise<SupportTicketResponseDto> {
    const ticket = this.ticketRepo.create({
      userId,
      subject: dto.subject,
      category: dto.category ?? 'other',
      description: dto.description ?? null,
      priority: dto.priority ?? 'medium',
      status: 'open',
      assignedToUserId: null,
      internalNote: null,
    });
    const saved = await this.ticketRepo.save(ticket);
    return this.toDto(saved);
  }

  /**
   * A report about another person. It is a ticket like any other, so admins
   * handle it in the same screen; `reportedUserId` says who it is about.
   * The caller checks that the reported account exists.
   */
  async createUserReport(
    reporterId: string,
    reportedUserId: string,
    dto: ReportUserDto,
  ): Promise<SupportTicketResponseDto> {
    if (dto.bookingId) {
      const booking = await this.ticketRepo.manager.getRepository(BookingRequest).findOne({
        where: { id: dto.bookingId },
        select: { id: true, customerId: true, welperId: true },
      });
      const parties = booking ? [booking.customerId, booking.welperId] : [];
      if (!parties.includes(reporterId) || !parties.includes(reportedUserId)) {
        throw new BadRequestException('bookingId is not a booking between these two people');
      }
    }
    const saved = await this.ticketRepo.save(
      this.ticketRepo.create({
        userId: reporterId,
        subject: `User report: ${USER_REPORT_REASON_LABELS[dto.reason]}`,
        category: USER_REPORT_CATEGORY,
        description: dto.details?.trim() || null,
        priority: 'high',
        status: 'open',
        assignedToUserId: null,
        internalNote: null,
        reportedUserId,
        bookingId: dto.bookingId ?? null,
      }),
    );
    return this.toDto(saved);
  }

  async findMine(
    userId: string,
    page = 1,
    limit = 20,
    highlight?: string,
  ): Promise<{
    data: SupportTicketResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const mine = this.ticketRepo.createQueryBuilder('ticket').where('ticket.userId = :userId', { userId });
    // Keep an older thread linked from Notifications on page one, without duplicating it later.
    if (highlight) {
      mine.orderBy('CASE WHEN ticket.id = :highlight THEN 0 ELSE 1 END', 'ASC').setParameter('highlight', highlight);
    }
    const [tickets, total] = await mine
      .addOrderBy('ticket.createdAt', 'DESC')
      .addOrderBy('ticket.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const replies = tickets.length ? await this.ticketRepo.manager.find(SupportTicketReply, {
      where: { ticketId: In(tickets.map(ticket => ticket.id)) },
      order: { createdAt: 'ASC', id: 'ASC' },
    }) : [];
    const totalPages = Math.ceil(total / limit) || 1;
    return {
      data: tickets.map(t => ({
        ...this.toDto(t),
        replies: replies.filter(reply => reply.ticketId === t.id)
          .map(reply => ({ body: reply.body, createdAt: reply.createdAt.toISOString() })),
      })),
      total,
      page,
      limit,
      totalPages,
    };
  }

  // Never serialize the entity directly. The requester projection deliberately
  // excludes staff notes, owner, report references and staff identities.
  private async adminRows(tickets: SupportTicket[], manager = this.ticketRepo.manager) {
    const ids = tickets.flatMap(t => [t.userId, t.reportedUserId, t.assignedToUserId])
      .filter((id): id is string => !!id);
    const accounts = ids.length ? await manager.find(UserAccount, {
      where: { id: In([...new Set(ids)]) }, select: { id: true, email: true },
    }) : [];
    const email = new Map(accounts.map(account => [account.id, account.email]));
    return tickets.map(t => ({
      ...this.toDto(t),
      revision: t.revision,
      assignedToUserId: t.assignedToUserId,
      reportedUserId: t.reportedUserId,
      bookingId: t.bookingId,
      requesterEmail: email.get(t.userId),
      reportedEmail: t.reportedUserId ? email.get(t.reportedUserId) : undefined,
      assigneeEmail: t.assignedToUserId ? email.get(t.assignedToUserId) : undefined,
    }));
  }

  async findAllForAdmin(actorId: string, query: AdminTicketQueryDto) {
    const { page, limit, status, priority, category, owner, userId, bookingId } = query;
    const qb = this.ticketRepo.createQueryBuilder('t').select([
      't.id', 't.userId', 't.category', 't.subject', 't.status', 't.priority', 't.createdAt', 't.updatedAt',
      't.revision', 't.assignedToUserId', 't.reportedUserId', 't.bookingId',
    ]);
    if (status === 'active') qb.andWhere("t.status IN ('open', 'in_progress')");
    else if (status && status !== 'all') qb.andWhere('t.status = :status', { status });
    if (priority) qb.andWhere('t.priority = :priority', { priority });
    if (category) qb.andWhere('t.category = :category', { category });
    if (owner === 'unassigned') qb.andWhere('t.assigned_to_user_id IS NULL');
    if (owner === 'mine') qb.andWhere('t.assigned_to_user_id = :actorId', { actorId });
    if (userId) qb.andWhere('(t.user_id = :userId OR t.reported_user_id = :userId)', { userId });
    if (bookingId) qb.andWhere('t.booking_id = :bookingId', { bookingId });
    const search = query.search?.trim();
    if (search) {
      const lookup = qb.subQuery().select('u.id').from(UserAccount, 'u').where('u.email ILIKE :pattern').getQuery();
      const literal = search.replace(/[%_\\]/g, '\\$&');
      qb.andWhere(`(t.subject ILIKE :pattern OR t.user_id IN ${lookup}
        OR CAST(t.id AS text) ILIKE :reference OR CAST(t.booking_id AS text) ILIKE :reference)`,
        { pattern: `%${literal}%`, reference: `${literal.replace(/^#(?=.)/, '')}%` });
    }
    if (status === 'active' || status === 'open' || status === 'in_progress') {
      qb.orderBy("CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END", 'ASC')
        .addOrderBy('t.created_at', 'ASC');
    } else {
      qb.orderBy('t.updated_at', 'DESC');
    }
    const [tickets, total] = await qb.addOrderBy('t.id', 'ASC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return {
      data: await this.adminRows(tickets), total, page, limit, totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async findByIdForAdmin(id: string, manager = this.ticketRepo.manager) {
    const ticket = await manager.findOneBy(SupportTicket, { id });
    if (!ticket) throw new NotFoundException('Support ticket not found');
    const [[row], replies, agents] = await Promise.all([
      this.adminRows([ticket], manager),
      manager.find(SupportTicketReply, {
        where: { ticketId: id }, order: { createdAt: 'ASC', id: 'ASC' },
      }),
      manager.find(UserAccount, {
        where: { accountType: AccountType.ADMIN, status: AccountStatus.ACTIVE },
        select: { id: true, email: true }, order: { email: 'ASC' },
      }),
    ]);
    return {
      ...row, internalNote: ticket.internalNote, agents,
      replies: replies.map(r => ({
        id: r.id, body: r.body, authorUserId: r.authorUserId, createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  private async lock(manager: EntityManager, id: string, revision: number) {
    const ticket = await manager.findOne(SupportTicket, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!ticket) throw new NotFoundException('Support ticket not found');
    if (ticket.revision !== revision) {
      throw new ConflictException('This ticket has changed. Review the latest version before continuing.');
    }
    return ticket;
  }

  async updateForAdmin(id: string, dto: UpdateSupportTicketAdminDto, actorUserId: string) {
    return this.ticketRepo.manager.transaction(async manager => {
      const ticket = await this.lock(manager, id, dto.expectedRevision);
      const changes: Record<string, unknown> = {};
      if (dto.status !== undefined && dto.status !== ticket.status) {
        ticket.status = dto.status;
        changes.status = dto.status;
      }
      if (dto.priority !== undefined && dto.priority !== ticket.priority) {
        ticket.priority = dto.priority;
        changes.priority = dto.priority;
      }
      if (dto.internalNote !== undefined) {
        const note = dto.internalNote?.trim() || null;
        if (ticket.internalNote !== note) {
          ticket.internalNote = note;
          changes.internalNote = note ? '[updated]' : '[cleared]';
        }
      }
      if (dto.assignedToUserId !== undefined && dto.assignedToUserId !== ticket.assignedToUserId) {
        const assignee = dto.assignedToUserId || null;
        if (assignee && (!UUID_RE.test(assignee) || !await manager.existsBy(UserAccount, {
          id: assignee, accountType: AccountType.ADMIN, status: AccountStatus.ACTIVE,
        }))) throw new BadRequestException('Choose an active administrator.');
        ticket.assignedToUserId = assignee;
        changes.assignedToUserId = assignee;
      }
      if (!Object.keys(changes).length) return this.findByIdForAdmin(id, manager);
      await manager.save(ticket);
      await manager.insert(AdminAuditLog, {
        actorUserId, action: 'admin.support_ticket.update', metadata: { ticketId: id, changes },
      });
      return this.findByIdForAdmin(id, manager);
    });
  }

  async replyForAdmin(id: string, dto: ReplyToTicketDto, actorUserId: string) {
    return this.ticketRepo.manager.transaction(async manager => {
      const ticket = await this.lock(manager, id, dto.expectedRevision);
      if (ticket.status === 'closed') throw new BadRequestException('Reopen the ticket before replying.');
      if (!await manager.existsBy(UserAccount, { id: ticket.userId, status: AccountStatus.ACTIVE })) {
        throw new BadRequestException('The requester account is unavailable. Nothing was sent.');
      }
      const body = dto.body.trim();
      const notification = await this.notifications.send({
        userId: ticket.userId, category: NotificationCategory.SYSTEM, channels: [NotificationChannel.IN_APP],
        title: `Welpco support · #${id.slice(0, 8)}`, body,
        metadata: { kind: 'support_reply', ticketId: id },
      }, manager);
      if (!notification) {
        throw new BadRequestException('The requester has disabled in-app system notifications. Nothing was sent.');
      }
      const reply = await manager.save(SupportTicketReply, { ticketId: id, authorUserId: actorUserId, body });
      // Even a reply with no status change must invalidate a second send from the same screen.
      await manager.increment(SupportTicket, { id }, 'revision', 1);
      await manager.insert(AdminAuditLog, {
        actorUserId, action: 'admin.support_ticket.reply', metadata: { ticketId: id, replyId: reply.id },
      });
      return this.findByIdForAdmin(id, manager);
    });
  }
}
