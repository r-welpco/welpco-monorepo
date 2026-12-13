import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

/**
 * Request logs carry names, never values: bodies and query strings hold
 * messages, addresses, tokens and other personal data. The path is kept (its
 * ids are what makes a line traceable) and the query string is reduced to its
 * parameter names.
 */
export function loggableUrl(url: string): string {
  const [path, queryString] = url.split('?', 2);
  if (!queryString) return path;
  const names = [...new Set(new URLSearchParams(queryString).keys())];
  return names.length > 0 ? `${path}?${names.join('&')}` : path;
}

/** The top-level field names of a JSON body, or nothing when there is no such body. */
export function loggableBodyFields(body: unknown): string {
  if (Array.isArray(body)) return ` - Body: array of ${body.length}`;
  if (!body || typeof body !== 'object' || Buffer.isBuffer(body)) return '';
  const fields = Object.keys(body);
  return fields.length > 0 ? ` - Body fields: ${fields.join(', ')}` : '';
}

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url, body } = request;
    const now = Date.now();

    const safeUrl = loggableUrl(url);
    this.logger.log(`${method} ${safeUrl}${loggableBodyFields(body)}`);

    const response = context.switchToHttp().getResponse();
    return next.handle().pipe(
      tap({
        next: (_data) => {
          const responseTime = Date.now() - now;
          this.logger.log(
            `${method} ${safeUrl} - ${responseTime}ms - Status: ${response.statusCode}`,
          );
        },
        error: (error) => {
          const responseTime = Date.now() - now;
          this.logger.error(
            `${method} ${safeUrl} - ${responseTime}ms - Error: ${error.message}`,
          );
        },
      }),
    );
  }
}
