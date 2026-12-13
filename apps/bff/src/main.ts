import { join } from 'path';
import { NestFactory } from '@nestjs/core';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { applyTrustProxy } from './common/http/trust-proxy';
import helmet from 'helmet';
import { collectMarketplaceDescriptionPolicyError } from './common/validators/marketplace-description.validator';

// Some columns store times without a time zone and are read in the process
// time zone. Pin it to UTC so they mean the same on every host.
process.env.TZ = 'UTC';

const defaultValidationExceptionFactory =
  new ValidationPipe().createExceptionFactory();

/** Origins allowed for credentialed browser requests (web app, admin app, etc.). */
function buildAllowedCorsOrigins(): string[] {
  const isDevelopment = process.env.NODE_ENV !== 'production';
  const explicit = process.env.CORS_ORIGINS?.split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (explicit?.length) {
    return [...new Set(explicit)];
  }

  const frontendUrl = process.env.FRONTEND_URL?.trim();

  if (isDevelopment) {
    const dev = new Set<string>([
      'http://localhost:8080',
      'http://localhost:8081',
      'http://localhost:8082',
      'http://localhost:3000',
      'http://127.0.0.1:8080',
      'http://127.0.0.1:8081',
      'http://127.0.0.1:8082',
    ]);
    if (frontendUrl) dev.add(frontendUrl);
    return [...dev];
  }

  if (frontendUrl) return [frontendUrl];
  return ['http://localhost:8080'];
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  // Rate limits and consent records key on req.ip: behind a proxy it must be the visitor's address.
  const trustedProxyHops = applyTrustProxy(app);

  // Security headers (API is called cross-origin from Next apps; avoid blocking fetch)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // BFF is an API; CSP is primarily enforced by the Next.js frontend.
      // Disable helmet's default CSP so it doesn't interfere with API responses.
      contentSecurityPolicy: false,
      hsts: { maxAge: 63_072_000, includeSubDomains: true, preload: true },
    }),
  );

  const allowedOrigins = buildAllowedCorsOrigins();

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'X-Requested-With',
      'X-Welpco-Role',
    ],
  });

  // Body parsers must use Nest's useBodyParser (not raw express.json) so req.rawBody is
  // set for Stripe webhook signature verification. Custom express.json() in bootstrap
  // runs before Nest registers parsers on listen() and breaks webhooks.
  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { limit: '1mb', extended: false });

  // Favicons (browsers hit /favicon.ico and /favicon.png on the API host)
  app.useStaticAssets(join(__dirname, '..', 'public'), {
    index: false,
    fallthrough: true,
  });

  // Global prefix
  app.setGlobalPrefix('api');

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        const policyError = collectMarketplaceDescriptionPolicyError(errors);
        if (policyError) {
          return new BadRequestException({
            code: 'MARKETPLACE_DESCRIPTION_POLICY_VIOLATION',
            message:
              'Public content must not include contact information or negotiation-related content',
            ...policyError,
          });
        }
        return defaultValidationExceptionFactory(errors);
      },
    }),
  );

  // Global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global logging interceptor
  app.useGlobalInterceptors(new LoggingInterceptor());

  // Swagger/OpenAPI configuration
  const config = new DocumentBuilder()
    .setTitle('Welpco BFF API')
    .setDescription(
      'Backend for Frontend API. Aggregates and proxies requests to microservices.',
    )
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: 'Enter JWT token',
        in: 'header',
      },
      'JWT-auth',
    )
    .addTag('Auth', 'Authentication endpoints')
    .addTag('Users', 'User management endpoints')
    .addTag('Profiles', 'Profile management endpoints')
    .addTag('Dashboard', 'Dashboard data aggregation endpoints')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  if (process.env.NODE_ENV !== 'production') {
    SwaggerModule.setup('api/docs', app, document, {
      customCss: '.swagger-ui .topbar { display: none }',
      customSiteTitle: 'Welpco BFF API',
      customJs: [
        'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.10.3/swagger-ui-bundle.js',
        'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.10.3/swagger-ui-standalone-preset.js',
      ],
      customCssUrl:
        'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.10.3/swagger-ui.css',
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  console.log(`BFF service is running on: http://localhost:${port}`);
  console.log(`Trusted proxy hops: ${trustedProxyHops}`);
  console.log(
    `Swagger documentation available at: http://localhost:${port}/api/docs`,
  );
}
bootstrap();
