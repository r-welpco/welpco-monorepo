import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * How many proxies in front of the backend are trusted to report the client
 * address. `TRUST_PROXY_HOPS` sets it; when unset it is 1 on Vercel (one proxy,
 * which replaces `X-Forwarded-For` with the visitor's address) and 0 elsewhere.
 *
 * A hop count, not `true`: Express then reads the address that many entries
 * from the right of `X-Forwarded-For`, which a client cannot forge.
 */
export function trustProxyHops(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.TRUST_PROXY_HOPS?.trim();
  if (raw) {
    if (!/^\d+$/.test(raw)) {
      throw new Error(`TRUST_PROXY_HOPS must be a whole number, got "${raw}"`);
    }
    return Number(raw);
  }
  return env.VERCEL ? 1 : 0;
}

/** Makes `req.ip` the client address instead of the proxy's. */
export function applyTrustProxy(
  app: NestExpressApplication,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const hops = trustProxyHops(env);
  app.set('trust proxy', hops);
  return hops;
}
