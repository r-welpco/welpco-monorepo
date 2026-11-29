import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchJson } from '../../../common/http/fetch-json';

/** https://docs.expo.dev/push-notifications/sending-notifications/ */
const SEND_URL = 'https://exp.host/--/api/v2/push/send';
const RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
/** Expo's per-request limits. */
export const EXPO_SEND_CHUNK = 100;
export const EXPO_RECEIPTS_CHUNK = 300;

const TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;

export function isExpoPushToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export interface ExpoPushMessage {
  to: string;
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  /** Android notification channel, created by the app. */
  channelId?: string;
  priority?: 'default' | 'normal' | 'high';
  /** iOS: groups notifications per conversation or booking. */
  threadId?: string;
}

export type ExpoPushTicket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message: string; details?: { error?: string } };

export type ExpoPushReceipt =
  | { status: 'ok' }
  | { status: 'error'; message: string; details?: { error?: string } };

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Thin HTTPS client for Expo's push service (docs/mobile-phase-4-plan.md,
 * P-D1). Returns one ticket per message, in order; a failed request yields
 * error tickets rather than throwing, so callers handle one shape.
 */
@Injectable()
export class ExpoPushClient {
  private readonly logger = new Logger(ExpoPushClient.name);

  constructor(private readonly config: ConfigService) {}

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    };
    const accessToken = this.config.get<string>('EXPO_ACCESS_TOKEN');
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    return headers;
  }

  async send(messages: readonly ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
    const tickets: ExpoPushTicket[] = [];
    for (const batch of chunk(messages, EXPO_SEND_CHUNK)) {
      try {
        const res = await fetchJson(SEND_URL, { method: 'POST', headers: this.headers(), body: JSON.stringify(batch) });
        const json = (await res.json().catch(() => null)) as { data?: ExpoPushTicket[]; errors?: unknown } | null;
        if (!res.ok || !Array.isArray(json?.data) || json.data.length !== batch.length) {
          this.logger.warn(`Expo push send failed (HTTP ${res.status})`);
          tickets.push(...batch.map(() => ({ status: 'error' as const, message: `HTTP ${res.status}` })));
          continue;
        }
        tickets.push(...json.data);
      } catch (err) {
        this.logger.warn(`Expo push send failed: ${(err as Error).message}`);
        tickets.push(...batch.map(() => ({ status: 'error' as const, message: (err as Error).message })));
      }
    }
    return tickets;
  }

  /** Receipts by ticket id. Missing ids aren't ready yet (or expired after 24 h). */
  async getReceipts(ticketIds: readonly string[]): Promise<Record<string, ExpoPushReceipt>> {
    const receipts: Record<string, ExpoPushReceipt> = {};
    for (const ids of chunk(ticketIds, EXPO_RECEIPTS_CHUNK)) {
      try {
        const res = await fetchJson(RECEIPTS_URL, { method: 'POST', headers: this.headers(), body: JSON.stringify({ ids }) });
        const json = (await res.json().catch(() => null)) as { data?: Record<string, ExpoPushReceipt> } | null;
        if (res.ok && json?.data) Object.assign(receipts, json.data);
        else this.logger.warn(`Expo push receipts failed (HTTP ${res.status})`);
      } catch (err) {
        this.logger.warn(`Expo push receipts failed: ${(err as Error).message}`);
      }
    }
    return receipts;
  }
}
