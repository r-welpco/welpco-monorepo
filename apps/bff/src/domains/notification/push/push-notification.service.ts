import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { PushDevice, type PushPlatform } from '../entities/push-device.entity';
import { ExpoPushClient, isExpoPushToken, type ExpoPushMessage } from './expo-push.client';

export interface PushPayload {
  title: string;
  body: string;
  /** Read by the app to open the right screen (docs/mobile-phase-4-plan.md, P-D6). */
  data: Record<string, string>;
  /** iOS groups notifications with the same thread id (one per booking). */
  threadId?: string;
}

export interface RegisterDeviceParams {
  token: string;
  platform: PushPlatform;
  locale?: string | null;
  appVersion?: string | null;
}

/** Receipts are ready ~15 min after sending and kept by Expo for 24 h. */
const RECEIPT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING_RECEIPTS = 10_000;

/**
 * Devices and push delivery (docs/mobile-phase-4-plan.md, P-D1/P-D2).
 * Sending is best effort: failures are logged, never thrown to the caller.
 */
@Injectable()
export class PushNotificationService {
  private readonly logger = new Logger(PushNotificationService.name);
  /** Ticket id → token and send time, for the receipt check. Lost on restart (acceptable). */
  private readonly pendingReceipts = new Map<string, { token: string; sentAt: number }>();

  constructor(
    @InjectRepository(PushDevice)
    private readonly deviceRepo: Repository<PushDevice>,
    private readonly client: ExpoPushClient,
    private readonly config: ConfigService,
  ) {}

  /**
   * `PUSH_NOTIFICATIONS_ENABLED=true|false` decides; unset means on, except
   * under Jest so tests never call Expo.
   */
  isEnabled(): boolean {
    const flag = this.config.get<string>('PUSH_NOTIFICATIONS_ENABLED');
    if (flag === 'false') return false;
    if (flag === 'true') return true;
    return process.env.JEST_WORKER_ID === undefined;
  }

  async registerDevice(userId: string, params: RegisterDeviceParams): Promise<void> {
    const token = params.token.trim();
    if (!isExpoPushToken(token)) {
      throw new Error('Not an Expo push token');
    }
    await this.deviceRepo.upsert(
      {
        userId,
        token,
        platform: params.platform,
        locale: params.locale ?? null,
        appVersion: params.appVersion ?? null,
        lastSeenAt: new Date(),
      },
      { conflictPaths: ['token'] },
    );
  }

  /** Only the owner can remove a token; returns whether one was removed. */
  async unregisterDevice(userId: string, token: string): Promise<boolean> {
    const result = await this.deviceRepo.delete({ userId, token: token.trim() });
    return (result.affected ?? 0) > 0;
  }

  async sendToUser(userId: string, payload: PushPayload): Promise<void> {
    if (!this.isEnabled()) return;
    const devices = await this.deviceRepo.find({ where: { userId } });
    if (devices.length === 0) return;

    const messages: ExpoPushMessage[] = devices.map((device) => ({
      to: device.token,
      title: payload.title,
      body: payload.body,
      data: payload.data,
      sound: 'default',
      priority: 'high',
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
    }));
    const tickets = await this.client.send(messages);
    const dead: string[] = [];
    tickets.forEach((ticket, i) => {
      const token = messages[i]!.to;
      if (ticket.status === 'ok') {
        if (this.pendingReceipts.size < MAX_PENDING_RECEIPTS) {
          this.pendingReceipts.set(ticket.id, { token, sentAt: Date.now() });
        }
      } else if (ticket.details?.error === 'DeviceNotRegistered') {
        dead.push(token);
      } else {
        this.logger.warn(`Push to a device of user ${userId} failed: ${ticket.message}`);
      }
    });
    await this.removeTokens(dead);
  }

  /** Prunes tokens that Expo reports as no longer registered. */
  @Cron('*/15 * * * *')
  async checkReceipts(): Promise<void> {
    if (!this.isEnabled() || this.pendingReceipts.size === 0) return;
    const now = Date.now();
    const ids = [...this.pendingReceipts.keys()];
    const receipts = await this.client.getReceipts(ids);
    const dead: string[] = [];
    for (const id of ids) {
      const pending = this.pendingReceipts.get(id)!;
      const receipt = receipts[id];
      if (!receipt) {
        if (now - pending.sentAt > RECEIPT_MAX_AGE_MS) this.pendingReceipts.delete(id);
        continue;
      }
      this.pendingReceipts.delete(id);
      if (receipt.status === 'error') {
        if (receipt.details?.error === 'DeviceNotRegistered') dead.push(pending.token);
        else this.logger.warn(`Push receipt error: ${receipt.message}`);
      }
    }
    await this.removeTokens(dead);
  }

  private async removeTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    await this.deviceRepo.delete({ token: In([...new Set(tokens)]) }).catch((err: Error) => {
      this.logger.warn(`Could not prune push tokens: ${err.message}`);
    });
  }
}
