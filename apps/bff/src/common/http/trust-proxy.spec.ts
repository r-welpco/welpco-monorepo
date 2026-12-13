import { Controller, Get, Req } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { applyTrustProxy, trustProxyHops } from './trust-proxy';

@Controller()
class IpController {
  @Get('ip')
  ip(@Req() req: Request) {
    return { ip: req.ip };
  }
}

describe('trustProxyHops', () => {
  it('is 0 when nothing is set', () => {
    expect(trustProxyHops({})).toBe(0);
  });

  it('is 1 on Vercel', () => {
    expect(trustProxyHops({ VERCEL: '1' })).toBe(1);
  });

  it('follows TRUST_PROXY_HOPS, also on Vercel', () => {
    expect(trustProxyHops({ TRUST_PROXY_HOPS: '2' })).toBe(2);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: '0', VERCEL: '1' })).toBe(0);
  });

  it('refuses a value that is not a whole number', () => {
    expect(() => trustProxyHops({ TRUST_PROXY_HOPS: 'true' })).toThrow('TRUST_PROXY_HOPS');
    expect(() => trustProxyHops({ TRUST_PROXY_HOPS: '-1' })).toThrow('TRUST_PROXY_HOPS');
  });
});

describe('applyTrustProxy', () => {
  async function appWith(env: NodeJS.ProcessEnv) {
    const moduleRef = await Test.createTestingModule({ controllers: [IpController] }).compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>();
    applyTrustProxy(app, env);
    await app.init();
    return app;
  }

  async function seenIp(app: NestExpressApplication, forwardedFor: string): Promise<string> {
    const res = await request(app.getHttpServer()).get('/ip').set('X-Forwarded-For', forwardedFor);
    return res.body.ip;
  }

  it('ignores the forwarded address with no trusted proxy', async () => {
    const app = await appWith({});
    expect(await seenIp(app, '203.0.113.7')).toMatch(/127\.0\.0\.1|::1/);
    await app.close();
  });

  it('reads the visitor address behind one proxy', async () => {
    const app = await appWith({ VERCEL: '1' });
    expect(await seenIp(app, '203.0.113.7')).toBe('203.0.113.7');
    await app.close();
  });

  it('takes the entry the proxy added, not one the client sent', async () => {
    const app = await appWith({ TRUST_PROXY_HOPS: '1' });
    expect(await seenIp(app, '198.51.100.99, 203.0.113.7')).toBe('203.0.113.7');
    await app.close();
  });
});
