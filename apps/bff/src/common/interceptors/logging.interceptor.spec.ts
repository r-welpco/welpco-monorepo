import { CallHandler, ExecutionContext, Logger } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import { loggableBodyFields, loggableUrl, LoggingInterceptor } from './logging.interceptor';

describe('LoggingInterceptor', () => {
  function contextFor(request: Record<string, unknown>): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ query: {}, params: {}, ...request }),
        getResponse: () => ({ statusCode: 200 }),
      }),
    } as unknown as ExecutionContext;
  }

  afterEach(() => jest.restoreAllMocks());

  it('logs the path and field names, never the values', (done) => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const context = contextFor({
      method: 'POST',
      url: '/api/bookings/b-123/disputes?token=secret-token&city=Montreal',
      body: {
        subject: 'The welper never came',
        description: 'Private details about my home',
        contact: { email: 'someone@example.com', refreshToken: 'refresh-secret' },
      },
      query: { token: 'secret-token', city: 'Montreal' },
      params: { bookingId: 'b-123' },
    });
    const next = { handle: () => of({ ok: true }) } as CallHandler;

    new LoggingInterceptor().intercept(context, next).subscribe({
      complete: () => {
        const lines = log.mock.calls.map(([line]) => String(line));
        expect(lines[0]).toBe(
          'POST /api/bookings/b-123/disputes?token&city - Body fields: subject, description, contact',
        );
        expect(lines[1]).toMatch(/^POST \/api\/bookings\/b-123\/disputes\?token&city - \d+ms - Status: 200$/);
        const output = lines.join(' ');
        for (const value of [
          'secret-token',
          'Montreal',
          'never came',
          'Private details',
          'someone@example.com',
          'refresh-secret',
        ]) {
          expect(output).not.toContain(value);
        }
        done();
      },
    });
  });

  it('keeps query values out of the error line too', (done) => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const context = contextFor({ method: 'GET', url: '/api/search?q=plumber+near+12+Main+St', body: undefined });
    const next = { handle: () => throwError(() => new Error('boom')) } as CallHandler;

    new LoggingInterceptor().intercept(context, next).subscribe({
      error: () => {
        const line = String(error.mock.calls[0]?.[0]);
        expect(line).toMatch(/^GET \/api\/search\?q - \d+ms - Error: boom$/);
        expect(line).not.toContain('Main');
        done();
      },
    });
  });

  it('reduces a URL to its path and parameter names', () => {
    expect(loggableUrl('/api/health')).toBe('/api/health');
    expect(loggableUrl('/api/bookings?status=pending&page=2&status=accepted')).toBe('/api/bookings?status&page');
    expect(loggableUrl('/api/bookings?')).toBe('/api/bookings');
  });

  it('describes a body without its content', () => {
    expect(loggableBodyFields(undefined)).toBe('');
    expect(loggableBodyFields({})).toBe('');
    expect(loggableBodyFields('raw text')).toBe('');
    expect(loggableBodyFields(Buffer.from('raw webhook payload'))).toBe('');
    expect(loggableBodyFields([{ message: 'hello' }, { message: 'again' }])).toBe(' - Body: array of 2');
    expect(loggableBodyFields({ message: 'hello', attachments: ['a.png'] })).toBe(' - Body fields: message, attachments');
  });
});
