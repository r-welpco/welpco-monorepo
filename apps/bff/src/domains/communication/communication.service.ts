import { formatWelperDisplayNameForCustomer } from '../../common/display-name.util';
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ChatThread } from './entities/chat-thread.entity';
import { Message } from './entities/message.entity';
import { BookingRequest } from '../booking/entities/booking-request.entity';
import { WelperProfile } from '../profile-management/entities/welper-profile.entity';
import { CustomerProfile } from '../profile-management/entities/customer-profile.entity';
import { BookingService } from '../booking/booking.service';
import { UsersService } from '../user-management/users/users.service';
import { BlockState, UserBlockService } from '../user-management/users/user-block.service';
import { WelperProfileService } from '../profile-management/welper-profile/welper-profile.service';
import { CustomerProfileService } from '../profile-management/customer-profile/customer-profile.service';
import { ServiceOfferingService } from '../profile-management/service-offering/service-offering.service';
import { MessageDto } from './dto/message.dto';
import { ChatThreadDto } from './dto/chat-thread.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { MessagesQueryDto, getMessagesQueryParams } from './dto/messages-query.dto';
import { ChatInboxItemDto } from './dto/chat-inbox-item.dto';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory } from '../notification/entities';
import {
  buildDashboardActionUrl,
  getFrontendBaseUrl,
} from '../notification/notification-locale.helper';
import { ApplicationSettingsService } from '../payment/application-settings.service';
import { isBookingParticipantMessagingOpen } from '../booking/dispute-report-window';

const INBOX_PREVIEW_MAX = 160;

function truncatePreview(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

/**
 * Wave 2: derive which side ("customer" or "welper") of the chat the
 * requesting user is on, given the booking. Throws if the user isn't a
 * participant — callers must precede this with `assertParticipant`.
 */
function resolveChatSide(
  booking: Pick<BookingRequest, 'customerId' | 'welperId'>,
  userId: string,
): 'customer' | 'welper' {
  if (booking.customerId === userId) return 'customer';
  if (booking.welperId === userId) return 'welper';
  // Defensive: assertParticipant should have caught this. We don't want to
  // silently default to one side if the user is somehow neither.
  throw new Error(
    `User ${userId} is neither customer nor welper of booking ${(booking as BookingRequest).id ?? '<unknown>'}`,
  );
}

function pickLastReadAt(
  thread: Pick<ChatThread, 'lastReadAtCustomer' | 'lastReadAtWelper'>,
  side: 'customer' | 'welper',
): string | null {
  const cursor = side === 'customer' ? thread.lastReadAtCustomer : thread.lastReadAtWelper;
  return cursor ? cursor.toISOString() : null;
}

@Injectable()
export class CommunicationService {
  private readonly logger = new Logger(CommunicationService.name);

  constructor(
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
    @InjectRepository(WelperProfile)
    private readonly welperProfileRepo: Repository<WelperProfile>,
    @InjectRepository(CustomerProfile)
    private readonly customerProfileRepo: Repository<CustomerProfile>,
    @InjectRepository(ChatThread)
    private readonly threadRepo: Repository<ChatThread>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    private readonly bookingService: BookingService,
    private readonly usersService: UsersService,
    private readonly welperProfileService: WelperProfileService,
    private readonly customerProfileService: CustomerProfileService,
    private readonly notificationService: NotificationService,
    private readonly applicationSettings: ApplicationSettingsService,
    private readonly serviceOfferingService: ServiceOfferingService,
    private readonly userBlockService: UserBlockService,
  ) {}

  /**
   * Ensures the current user is the customer or welper of the booking. Throws if not.
   */
  private async assertParticipant(
    bookingId: string,
    userId: string,
    accountType: string,
  ): Promise<void> {
    await this.bookingService.findById(bookingId, userId, accountType);
  }

  private async assertMessagingAllowed(bookingId: string): Promise<BookingRequest> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    const windowMinutes = await this.applicationSettings.getDisputeReportWindowMinutes();
    if (!isBookingParticipantMessagingOpen(booking, windowMinutes)) {
      throw new BadRequestException(
        `Messaging is only available for ${windowMinutes} minutes after service completion`,
      );
    }
    return booking;
  }

  private async ensureThread(bookingId: string): Promise<ChatThread> {
    const existing = await this.threadRepo.findOne({ where: { bookingId } });
    if (existing) return existing;
    try {
      return await this.threadRepo.save(this.threadRepo.create({ bookingId }));
    } catch (err) {
      // Both participants can open the same booking at once.
      if ((err as { code?: string }).code !== '23505') throw err;
      return this.threadRepo.findOneOrFail({ where: { bookingId } });
    }
  }

  async getOrCreateThread(
    bookingId: string,
    userId: string,
    accountType: string,
  ): Promise<ChatThreadDto> {
    await this.assertParticipant(bookingId, userId, accountType);

    const thread = await this.ensureThread(bookingId);

    // Wave 2: return only the requesting user's lastReadAt — the other party's
    // cursor is private metadata.
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    const side = booking ? resolveChatSide(booking, userId) : null;
    return this.toThreadDto(thread, side, await this.blockStateFor(booking, userId));
  }

  /**
   * Wave 2 (BFF): mark the requesting user's lastReadAt cursor to NOW().
   * Idempotent — calling twice in a row just bumps the timestamp.
   *
   * Returns the freshly-bumped cursor in the same shape as `getOrCreateThread`
   * so the client can swap state without a follow-up read.
   */
  async markThreadRead(
    bookingId: string,
    userId: string,
    accountType: string,
  ): Promise<ChatThreadDto> {
    await this.assertParticipant(bookingId, userId, accountType);

    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      // assertParticipant should have thrown a NotFound first, but keep
      // defensive for repo ordering edge cases.
      throw new Error(`Booking ${bookingId} not found`);
    }
    const side = resolveChatSide(booking, userId);

    let thread = await this.threadRepo.findOne({ where: { bookingId } });
    if (!thread) {
      thread = this.threadRepo.create({ bookingId });
    }
    const now = new Date();
    if (side === 'customer') {
      thread.lastReadAtCustomer = now;
    } else {
      thread.lastReadAtWelper = now;
    }
    const saved = await this.threadRepo.save(thread);
    return this.toThreadDto(saved, side, await this.blockStateFor(booking, userId));
  }

  async getMessages(
    bookingId: string,
    userId: string,
    accountType: string,
    query: MessagesQueryDto,
  ): Promise<{
    data: MessageDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    /** When the other participant last opened the chat, for "Seen". */
    otherLastReadAt: string | null;
  }> {
    if (query.scope === 'conversation') {
      return this.conversationMessages(bookingId, userId, query);
    }
    await this.assertParticipant(bookingId, userId, accountType);

    const { page, limit, skip } = getMessagesQueryParams(query);

    const thread = await this.threadRepo.findOne({ where: { bookingId } });
    if (!thread) {
      return {
        data: [],
        total: 0,
        page,
        limit,
        totalPages: 0,
        otherLastReadAt: null,
      };
    }

    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    const otherSide =
      booking?.customerId === userId ? 'welper' : booking?.welperId === userId ? 'customer' : null;

    const [messages, total] = await this.messageRepo.findAndCount({
      where: { chatThreadId: thread.id },
      // `desc` (mobile): page 1 is the newest messages. Ties broken by id so
      // offset pages never repeat or skip a message.
      order: query.order === 'desc' ? { createdAt: 'DESC', id: 'DESC' } : { createdAt: 'ASC', id: 'ASC' },
      skip,
      take: limit,
    });

    const dtos = await Promise.all(
      messages.map((msg) => this.toMessageDto(msg)),
    );

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      data: dtos,
      total,
      page,
      limit,
      totalPages,
      otherLastReadAt: otherSide ? pickLastReadAt(thread, otherSide) : null,
    };
  }

  private async conversationMessages(bookingId: string, userId: string, query: MessagesQueryDto) {
    // Polling only needs the two participant IDs, not the full booking and payment details.
    const anchor = await this.bookingRepo.findOne({
      where: { id: bookingId },
      select: { customerId: true, welperId: true },
    });
    if (!anchor) throw new NotFoundException('Booking not found');
    if (anchor.customerId !== userId && anchor.welperId !== userId) {
      throw new ForbiddenException('You are not a participant of this booking');
    }
    const side = resolveChatSide(anchor, userId);
    const { page, limit, skip } = getMessagesQueryParams(query);
    const order = query.order === 'desc' ? 'DESC' : 'ASC';
    const [messages, total] = await this.messageRepo.createQueryBuilder('message')
      .innerJoinAndSelect('message.chatThread', 'thread')
      .innerJoin(BookingRequest, 'booking', 'booking.id = thread.bookingId')
      .where('booking.customerId = :customerId AND booking.welperId = :welperId', {
        customerId: anchor.customerId, welperId: anchor.welperId,
      })
      .orderBy('message.createdAt', order).addOrderBy('message.id', order)
      .offset(skip).limit(limit).getManyAndCount();

    const data = messages.map((message) => {
      const own = message.senderId === userId;
      const reader = own ? (side === 'customer' ? 'welper' : 'customer') : side;
      const cursor = pickLastReadAt(message.chatThread, reader);
      const read = !!cursor && Date.parse(cursor) >= message.createdAt.getTime();
      return {
        id: message.id, senderId: message.senderId,
        senderDisplayName: message.senderId === anchor.customerId ? 'Customer' : 'Welper',
        bookingId: message.chatThread.bookingId, content: message.content,
        createdAt: message.createdAt.toISOString(), seen: own && read, unread: !own && !read,
      };
    });
    return { data, total, page, limit, totalPages: Math.ceil(total / limit), otherLastReadAt: null };
  }

  /**
   * Advance only the caller's cursors, up to the newest message displayed. The merged
   * conversation is one timeline, so every thread with the same person moves up to that
   * point: an older thread whose messages were never paged in cannot stay unread forever.
   */
  async readMessages(userId: string, ids: string[]): Promise<void> {
    await this.threadRepo.query(
      `UPDATE chat_threads t SET
         last_read_at_customer = CASE WHEN b.customer_id = $1 THEN GREATEST(t.last_read_at_customer, r.at) ELSE t.last_read_at_customer END,
         last_read_at_welper = CASE WHEN b.welper_id = $1 THEN GREATEST(t.last_read_at_welper, r.at) ELSE t.last_read_at_welper END
       FROM booking_requests b, (
         SELECT rb.customer_id, rb.welper_id, max(m.created_at) AS at FROM messages m
         JOIN chat_threads rt ON rt.id = m.chat_thread_id
         JOIN booking_requests rb ON rb.id = rt.booking_id
         WHERE m.id = ANY($2::uuid[]) AND m.sender_id <> $1 AND $1 IN (rb.customer_id, rb.welper_id)
         GROUP BY rb.customer_id, rb.welper_id
       ) r
       WHERE b.id = t.booking_id AND b.customer_id = r.customer_id AND b.welper_id = r.welper_id`,
      [userId, ids],
    );
  }

  async listChatInbox(userId: string, _accountType: string, grouped = false): Promise<ChatInboxItemDto[]> {
    const bookings = await this.bookingRepo.find({
      where: [{ customerId: userId }, { welperId: userId }],
      select: { id: true, customerId: true, welperId: true, status: true, scheduledDate: true,
        scheduledStartTime: true, serviceOfferingId: true, updatedAt: true, completedAt: true },
      order: { updatedAt: 'DESC' },
    });
    if (!bookings.length) return [];

    const windowMinutes = await this.applicationSettings.getDisputeReportWindowMinutes();
    const open = new Set(bookings.filter((b) =>
      isBookingParticipantMessagingOpen(b, windowMinutes),
    ).map((b) => b.id));
    const threads = await this.threadRepo.find({
      where: { bookingId: In(bookings.map((b) => b.id)) },
    });
    const threadByBookingId = new Map(threads.map((t) => [t.bookingId, t]));

    const threadIds = threads.map((t) => t.id);
    const lastByThreadId = new Map<
      string,
      { content: string; createdAt: Date; senderId: string; incoming: Date | null }
    >();

    if (threadIds.length > 0) {
      const rows: Array<{
        chat_thread_id: string;
        content: string;
        created_at: Date;
        sender_id: string;
        incoming: Date | null;
      }> = await this.messageRepo.query(
        `SELECT DISTINCT ON (chat_thread_id) chat_thread_id, content, created_at, sender_id,
           max(created_at) FILTER (WHERE sender_id <> $2) OVER (PARTITION BY chat_thread_id) AS incoming
         FROM messages
         WHERE chat_thread_id = ANY($1)
         ORDER BY chat_thread_id, created_at DESC, id DESC`,
        [threadIds, userId],
      );
      for (const r of rows) {
        lastByThreadId.set(r.chat_thread_id, {
          content: r.content,
          createdAt: new Date(r.created_at),
          senderId: r.sender_id,
          incoming: r.incoming,
        });
      }
    }

    const messageableBookings = bookings.filter((b) => {
      const thread = threadByBookingId.get(b.id);
      return open.has(b.id) || (grouped && thread && lastByThreadId.has(thread.id));
    });
    const items: ChatInboxItemDto[] = messageableBookings.map((booking) => {
      const thread = threadByBookingId.get(booking.id);
      const last = thread ? lastByThreadId.get(thread.id) : undefined;
      const isCustomer = booking.customerId === userId;
      const otherPartyId = isCustomer ? booking.welperId : booking.customerId;
      // Wave 2: surface only the requesting user's read cursor. Threads that
      // don't exist yet (no message ever sent) have no cursor — `null`.
      const lastReadAt = thread
        ? pickLastReadAt(thread, isCustomer ? 'customer' : 'welper')
        : null;

      const lastAt = last?.createdAt ?? null;
      const bookingUpdated = booking.updatedAt.getTime();
      const sortTime = Math.max(lastAt?.getTime() ?? 0, bookingUpdated);
      const sortAt = new Date(sortTime).toISOString();

      return {
        bookingId: booking.id,
        status: booking.status,
        scheduledDate: booking.scheduledDate,
        scheduledStartTime: booking.scheduledStartTime,
        otherPartyId,
        myRole: isCustomer ? 'customer' : 'welper',
        lastMessageAt: lastAt?.toISOString() ?? null,
        lastMessagePreview: last ? truncatePreview(last.content, INBOX_PREVIEW_MAX) : null,
        lastMessageSenderId: last?.senderId ?? null,
        sortAt,
        unread: !!last?.incoming && (!lastReadAt || new Date(last.incoming).getTime() > Date.parse(lastReadAt)),
        lastReadAt,
      };
    });

    items.sort((a, b) => (a.sortAt < b.sortAt ? 1 : a.sortAt > b.sortAt ? -1 : 0));

    const welperIds = [
      ...new Set(
        messageableBookings
          .filter((b) => b.customerId === userId)
          .map((b) => b.welperId),
      ),
    ];
    const customerIds = [
      ...new Set(
        messageableBookings
          .filter((b) => b.welperId === userId)
          .map((b) => b.customerId),
      ),
    ];

    const [welperProfiles, customerProfiles, offeringLabelById] = await Promise.all([
      welperIds.length
        ? this.welperProfileRepo.find({
            where: { welperId: In(welperIds) },
            select: {
              welperId: true,
              firstName: true,
              lastName: true,
              profilePhotoUrl: true
            },
          })
        : Promise.resolve([] as WelperProfile[]),
      customerIds.length
        ? this.customerProfileRepo.find({
            where: { customerId: In(customerIds) },
            select: {
              customerId: true,
              firstName: true,
              lastName: true,
              profilePhotoUrl: true
            },
          })
        : Promise.resolve([] as CustomerProfile[]),
      // Same label the bookings list returns as `offeringLabel` (two batched
      // queries for the whole inbox). Display-only: a failure must not take
      // the inbox down, so it degrades to "no label".
      this.serviceOfferingService
        .findCategoryLabelsByIds(messageableBookings.map((b) => b.serviceOfferingId))
        .catch((err: unknown) => {
          this.logger.warn(
            `Chat inbox: offering labels unavailable (${err instanceof Error ? err.message : String(err)})`,
          );
          return new Map<string, string>();
        }),
    ]);

    const welperById = new Map(welperProfiles.map((p) => [p.welperId, p]));
    const customerById = new Map(customerProfiles.map((p) => [p.customerId, p]));

    const byId = new Map(messageableBookings.map((b) => [b.id, b]));
    for (const item of items) {
      const booking = byId.get(item.bookingId);
      if (!booking) continue;
      item.offeringLabel = offeringLabelById.get(booking.serviceOfferingId) ?? null;
      if (booking.customerId === userId) {
        const welper = welperById.get(booking.welperId);
        item.otherPartyFirstName = welper?.firstName?.trim() || null;
        item.otherPartyDisplayName = welper?.firstName?.trim()
          ? formatWelperDisplayNameForCustomer(welper.firstName, welper.lastName)
          : null;
        item.otherPartyPhotoUrl = welper?.profilePhotoUrl ?? null;
      } else {
        const customer = customerById.get(booking.customerId);
        item.otherPartyFirstName = customer?.firstName?.trim() || null;
        item.otherPartyDisplayName = customer?.firstName?.trim()
          ? formatWelperDisplayNameForCustomer(customer.firstName, customer.lastName)
          : null;
        item.otherPartyPhotoUrl = customer?.profilePhotoUrl ?? null;
      }
    }

    if (!grouped) return items;

    const groups = new Map<string, ChatInboxItemDto[]>();
    for (const item of items) {
      const key = `${item.myRole}:${item.otherPartyId}`;
      const group = groups.get(key) ?? [];
      group.push(item);
      groups.set(key, group);
    }
    return Array.from(groups.values(), (group) => {
      // Keep the preview independent from the booking selected for replies.
      group.sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
      const latest = group[0];
      const contexts = group.map(({ bookingId, scheduledDate, scheduledStartTime, status, offeringLabel }) =>
        ({ bookingId, scheduledDate, scheduledStartTime, status, offeringLabel, open: open.has(bookingId) }));
      const active = latest.lastMessageAt && contexts[0].open ? contexts[0] :
        contexts.find((c) => c.status === 'in_progress') ?? contexts.find((c) => c.open) ?? contexts[0];
      return {
        ...latest,
        ...active,
        bookings: contexts,
        unread: group.some((item) => item.unread),
      };
    }).sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  }

  async sendMessage(
    bookingId: string,
    userId: string,
    accountType: string,
    dto: SendMessageDto,
  ): Promise<MessageDto> {
    await this.assertParticipant(bookingId, userId, accountType);
    const booking = await this.assertMessagingAllowed(bookingId);
    await this.userBlockService.assertNotBlocked(booking.customerId, booking.welperId);
    const content = dto.content.trim();
    if (!content) {
      throw new BadRequestException('Message content cannot be empty');
    }

    const thread = await this.ensureThread(bookingId);

    const message = this.messageRepo.create({
      chatThreadId: thread.id,
      senderId: userId,
      content,
    });
    let saved: Message;
    if (dto.clientMessageId) {
      // Insert only. A retried send must never update an existing message.
      message.id = dto.clientMessageId;
      try {
        await this.messageRepo.insert(message);
        saved = message;
      } catch (err) {
        if ((err as { code?: string }).code !== '23505') throw err;
        const previous = await this.messageRepo.findOne({
          where: { id: message.id, chatThreadId: thread.id, senderId: userId },
        });
        if (!previous || previous.content !== content) {
          throw new ConflictException('Message ID already used');
        }
        // Already persisted. Do not dispatch another notification.
        return { ...await this.toMessageDto(previous), bookingId };
      }
    } else {
      saved = await this.messageRepo.save(message);
    }
    const savedDto = { ...await this.toMessageDto(saved), bookingId };

    // Notification failure must never turn a persisted message into a retry.
    try {
      const recipientId =
        booking.customerId === userId ? booking.welperId : booking.customerId;
      const locale =
        (await this.notificationService.resolveLocaleForUser(recipientId)) === 'fr'
          ? 'fr'
          : 'en';
      const link = buildDashboardActionUrl(
        getFrontendBaseUrl(),
        `/dashboard/messages/${bookingId}`,
        locale,
      );
      // Honest body: keep a short preview so the recipient can triage from
      // the bell, but don't leak long content into email subject lines.
      const preview = saved.content.length > 80 ? `${saved.content.slice(0, 80)}…` : saved.content;
      await this.notificationService.send({
        userId: recipientId,
        category: NotificationCategory.MESSAGE,
        title: locale === 'fr' ? 'Nouveau message' : 'New message',
        body: preview,
        metadata: { bookingId, conversationId: `${booking.customerId}:${booking.welperId}`, messageId: saved.id, threadId: thread.id, actionUrl: link },
        newMessageEmail: { messagesUrl: link },
        // On the phone the sender's name reads better than "New message".
        // The display name falls back to an email address; never push that.
        push: savedDto.senderDisplayName && !savedDto.senderDisplayName.includes('@')
          ? { title: savedDto.senderDisplayName }
          : undefined,
      });
    } catch (err) {
      this.logger.warn(`Failed to emit message notification: ${(err as Error).message}`);
    }

    return savedDto;
  }

  /** Whether a block closes this conversation, seen from the requesting user. */
  private async blockStateFor(
    booking: Pick<BookingRequest, 'customerId' | 'welperId'> | null,
    userId: string,
  ): Promise<BlockState> {
    if (!booking) return { blocked: false, blockedByMe: false };
    const otherId = booking.customerId === userId ? booking.welperId : booking.customerId;
    return this.userBlockService.stateBetween(userId, otherId);
  }

  private toThreadDto(
    thread: ChatThread,
    side: 'customer' | 'welper' | null,
    blockState: BlockState,
  ): ChatThreadDto {
    return {
      id: thread.id,
      bookingId: thread.bookingId,
      createdAt: thread.createdAt.toISOString(),
      updatedAt: thread.updatedAt.toISOString(),
      // Defensive: when side resolution failed (booking row not found), surface
      // null rather than leaking the wrong party's cursor.
      lastReadAt: side ? pickLastReadAt(thread, side) : null,
      blocked: blockState.blocked,
      blockedByMe: blockState.blockedByMe,
    };
  }

  private async toMessageDto(message: Message): Promise<MessageDto> {
    let senderDisplayName = 'User';
    let senderPhotoUrl: string | null = null;
    try {
      const welperProfile = await this.welperProfileService
        .findByWelperId(message.senderId)
        .catch(() => null);
      if (welperProfile?.firstName != null || welperProfile?.lastName != null) {
        // Same public form as everywhere else: the last name stays an initial, also in push text.
        senderDisplayName = formatWelperDisplayNameForCustomer(welperProfile.firstName, welperProfile.lastName);
        senderPhotoUrl = welperProfile.profilePhotoUrl ?? null;
        return {
          id: message.id,
          senderId: message.senderId,
          senderDisplayName,
          senderPhotoUrl,
          content: message.content,
          createdAt: message.createdAt.toISOString(),
        };
      }
    } catch {
      // try customer profile
    }
    try {
      const customerProfile = await this.customerProfileService
        .findByCustomerId(message.senderId)
        .catch(() => null);
      if (customerProfile?.firstName != null || customerProfile?.lastName != null) {
        senderDisplayName = formatWelperDisplayNameForCustomer(customerProfile.firstName, customerProfile.lastName, 'Customer');
        senderPhotoUrl = customerProfile.profilePhotoUrl ?? null;
        return {
          id: message.id,
          senderId: message.senderId,
          senderDisplayName,
          senderPhotoUrl,
          content: message.content,
          createdAt: message.createdAt.toISOString(),
        };
      }
    } catch {
      // fallback to email
    }
    try {
      const user = await this.usersService.findById(message.senderId);
      senderDisplayName = user.email;
    } catch {
      // keep default
    }
    return {
      id: message.id,
      senderId: message.senderId,
      senderDisplayName,
      senderPhotoUrl,
      content: message.content,
      createdAt: message.createdAt.toISOString(),
    };
  }
}
