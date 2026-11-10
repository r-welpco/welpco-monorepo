import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import type { TestingModuleBuilder } from '@nestjs/testing';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { resolveEffectiveRole, ROLE_MODE_HEADER } from '../../src/common/auth/effective-role.util';
import { JwtStrategy } from '../../src/common/auth/strategies/jwt.strategy';
import { EmailVerifiedGuard } from '../../src/common/guards/email-verified.guard';

interface Payload {
  sub?: string;
  email?: string;
  accountType?: string;
}

/**
 * JWT strategy for specs that mock the domain services and sign tokens for
 * made-up accounts (`user-1`, `welper-1`). The real strategy loads the account
 * from the database, which those ids can't satisfy; this one verifies the
 * signature and expiry the same way and then trusts the payload.
 *
 * Specs that seed real accounts (see `e2e-app.helper.ts`) should keep the real
 * strategy, so revocation, status and signup checks stay covered.
 */
@Injectable()
export class PayloadTrustingJwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') as string,
      passReqToCallback: true,
    });
  }

  validate(req: Request, payload: Payload) {
    if (!payload.sub) throw new UnauthorizedException('Invalid token payload');
    const accountType = payload.accountType ?? 'Customer';
    const effectiveRole = resolveEffectiveRole(accountType as never, req.headers[ROLE_MODE_HEADER]);
    if (!effectiveRole) throw new UnauthorizedException('Unsupported account type');
    return { userId: payload.sub, email: payload.email, accountType, effectiveRole, signupCompleted: true };
  }
}

/** Use on a testing-module builder: `withPayloadTrustingJwt(Test.createTestingModule(...))`. */
export function withPayloadTrustingJwt(builder: TestingModuleBuilder): TestingModuleBuilder {
  return builder.overrideProvider(JwtStrategy).useClass(PayloadTrustingJwtStrategy);
}

/**
 * For specs that mock the domain services and use made-up ids: the email
 * verification guard reads the account from the database, so let it pass.
 * Its own behaviour is covered by email-verified.guard.spec.ts.
 */
export function withEmailVerifiedBypass(builder: TestingModuleBuilder): TestingModuleBuilder {
  return builder.overrideGuard(EmailVerifiedGuard).useValue({ canActivate: () => true });
}
