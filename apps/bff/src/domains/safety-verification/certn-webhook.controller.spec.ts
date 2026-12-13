import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { CertnWebhookController } from './certn-webhook.controller';
import { BackgroundCheckService } from './background-check.service';

describe('CertnWebhookController', () => {
  let controller: CertnWebhookController;
  let backgroundCheckService: { handleCertnWebhook: jest.Mock };
  let configGet: jest.Mock;
  const originalNodeEnv = process.env.NODE_ENV;

  const body = { report_status: 'COMPLETE', applicant_id: 'app-1' };

  const rawBody = Buffer.from(JSON.stringify(body));
  const req = { rawBody } as never;
  const now = () => Math.floor(Date.now() / 1000);
  const v1 = (timestamp: number, secret: string, raw: Buffer = rawBody) =>
    createHmac('sha256', secret).update(`${timestamp}.`).update(raw).digest('hex');
  const header = (timestamp: number, secret: string) => `t=${timestamp},v1=${v1(timestamp, secret)}`;

  beforeEach(async () => {
    backgroundCheckService = { handleCertnWebhook: jest.fn().mockResolvedValue(undefined) };
    configGet = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CertnWebhookController],
      providers: [
        { provide: ConfigService, useValue: { get: configGet } },
        { provide: BackgroundCheckService, useValue: backgroundCheckService },
      ],
    }).compile();

    controller = module.get<CertnWebhookController>(CertnWebhookController);
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    jest.clearAllMocks();
  });

  describe('missing CERTN_WEBHOOK_SECRET', () => {
    it('rejects the webhook in production without processing it (fail-closed)', async () => {
      process.env.NODE_ENV = 'production';
      configGet.mockReturnValue(undefined);

      await expect(controller.handleCertn(body, undefined, req)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(backgroundCheckService.handleCertnWebhook).not.toHaveBeenCalled();
    });

    it('accepts the webhook with a warning outside production', async () => {
      process.env.NODE_ENV = 'development';
      configGet.mockReturnValue(undefined);
      const warnSpy = jest
        .spyOn((controller as any).logger, 'warn')
        .mockImplementation(() => undefined);

      await expect(controller.handleCertn(body, undefined, req)).resolves.toEqual({
        received: true,
      });
      expect(backgroundCheckService.handleCertnWebhook).toHaveBeenCalledWith(body);
      expect(warnSpy).toHaveBeenCalled();
    });
  });

  describe('with CERTN_WEBHOOK_SECRET configured', () => {
    const secret = 'test-secret';

    beforeEach(() => {
      configGet.mockReturnValue(secret);
    });

    const expectRejected = async (signature: string | undefined, request: never = req) => {
      await expect(controller.handleCertn(body, signature, request)).rejects.toThrow(
        BadRequestException,
      );
      expect(backgroundCheckService.handleCertnWebhook).not.toHaveBeenCalled();
    };

    it('accepts a delivery signed the way Certn signs it', async () => {
      await expect(controller.handleCertn(body, header(now(), secret), req)).resolves.toEqual({
        received: true,
      });
      expect(backgroundCheckService.handleCertnWebhook).toHaveBeenCalledWith(body);
    });

    it('accepts when any v1 matches (secret being replaced)', async () => {
      const t = now();
      const signature = `t=${t},v1=${v1(t, 'old-secret')},v1=${v1(t, secret)},v0=ignored`;
      await expect(controller.handleCertn(body, signature, req)).resolves.toEqual({ received: true });
    });

    it('rejects a missing header', async () => {
      await expectRejected(undefined);
    });

    it('rejects a signature made with another secret', async () => {
      await expectRejected(header(now(), 'wrong-secret'));
    });

    it('rejects when the body was changed after signing', async () => {
      const tampered = { rawBody: Buffer.from(JSON.stringify({ ...body, report_status: 'CLEAR' })) };
      await expectRejected(header(now(), secret), tampered as never);
    });

    it('rejects a delivery older than five minutes', async () => {
      await expectRejected(header(now() - 301, secret));
    });

    it('rejects a bare hash without a timestamp', async () => {
      const bare = createHmac('sha256', secret).update(rawBody).digest('hex');
      await expectRejected(`sha256=${bare}`);
    });

    it('rejects when the raw body is not available', async () => {
      await expectRejected(header(now(), secret), {} as never);
    });
  });
});
