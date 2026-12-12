import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, of, throwError } from 'rxjs';
import { catchError, delay, mergeMap } from 'rxjs/operators';

const isColdStartError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("Can't reach database server") ||
    message.includes('Connection refused') ||
    message.includes('ECONNREFUSED') ||
    message.includes('Timed out fetching a new connection') ||
    message.includes('Server has closed the connection')
  );
};

/**
 * A serverless database that scales to zero can refuse the first connection of a
 * request while it wakes. Read-only requests are retried once, so a customer who
 * happens to be the first visitor after a quiet period sees data, not a 500.
 * Writes are never retried here, because a retry could duplicate them.
 */
@Injectable()
export class ColdStartRetryInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{ method?: string }>();
    const isRead = request.method === 'GET';
    return next.handle().pipe(
      catchError((error) => {
        if (!isRead || !isColdStartError(error)) return throwError(() => error);
        return of(null).pipe(
          delay(1500),
          mergeMap(() => next.handle()),
        );
      }),
    );
  }
}
