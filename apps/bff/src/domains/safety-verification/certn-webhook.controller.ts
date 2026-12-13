import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { BackgroundCheckService } from './background-check.service';

type RequestWithRawBody = Request & { rawBody?: Buffer };

/** How old a signed delivery may be. Certn signs every retry afresh. */
const SIGNATURE_TOLERANCE_SECONDS = 300;

@ApiTags('Webhooks')
@Controller('webhooks')
export class CertnWebhookController {
  private readonly logger = new Logger(CertnWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly backgroundCheckService: BackgroundCheckService,
  ) {}

  @Post('certn')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Certn background check status webhook' })
  async handleCertn(
    @Body() body: Record<string, unknown>,
    @Headers('certn-signature') signature: string | undefined,
    @Req() req: RequestWithRawBody,
  ) {
    const secret = this.config.get<string>('CERTN_WEBHOOK_SECRET');
    if (secret) {
      if (!signature || !req.rawBody || !this.verifySignature(req.rawBody, signature, secret)) {
        throw new BadRequestException('Invalid Certn webhook signature');
      }
    } else if (process.env.NODE_ENV === 'production') {
      // Fail closed: a misconfigured production environment must never accept
      // unsigned payloads — anyone could forge background-check results.
      this.logger.error(
        'CERTN_WEBHOOK_SECRET not set in production — rejecting webhook (fail-closed)',
      );
      throw new ServiceUnavailableException('Webhook verification is not configured');
    } else {
      this.logger.warn(
        'CERTN_WEBHOOK_SECRET not set — accepting webhook without verification (non-production only)',
      );
    }

    await this.backgroundCheckService.handleCertnWebhook(body as never);
    return { received: true };
  }

  /**
   * Certn's scheme (docs.certn.co, "Use webhooks"): the `Certn-Signature` header is
   * `t=<unix seconds>,v1=<hex>[,v1=<hex>]`, and each v1 is the HMAC-SHA256 of
   * `<t>.<request body as sent>` with the signing secret. More than one v1 appears
   * while a secret is being replaced; other schemes are ignored.
   */
  private verifySignature(rawBody: Buffer, header: string, secret: string): boolean {
    let timestamp: string | undefined;
    const signatures: string[] = [];
    for (const part of header.split(',')) {
      const separator = part.indexOf('=');
      if (separator === -1) continue;
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (key === 't') timestamp = value;
      else if (key === 'v1') signatures.push(value);
    }
    if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) return false;
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) return false;

    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest();
    return signatures.some((signature) => {
      const provided = Buffer.from(signature, 'hex');
      return provided.length === expected.length && timingSafeEqual(provided, expected);
    });
  }
}
