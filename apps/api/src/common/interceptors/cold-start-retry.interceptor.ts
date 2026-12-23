import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, of, throwError } from 'rxjs';
import { catchError, delay, mergeMap } from 'rxjs/operators';
import { connectionErrorCode } from '../prisma/connection-error';

/**
 * A serverless database that scales to zero can refuse the first connection of a
 * request while it wakes. Read-only requests are retried once, so a customer who
 * happens to be the first visitor after a quiet period sees data, not a 500.
 * Writes are never retried here, because a retry could duplicate them.
 *
 * Only P1001 is retried here: the database was never reached, so nothing ran.
 * P1002 is not, because it means the server was reached and then timed out, and
 * a GET handler in this app can write - the lazy expiry sweep runs inside the
 * availability read - so re-running the handler could repeat a write. Every
 * other failure, including a pool timeout, is left alone.
 */
@Injectable()
export class ColdStartRetryInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{ method?: string }>();
    const isRead = request.method === 'GET';
    return next.handle().pipe(
      catchError((error) => {
        if (!isRead || connectionErrorCode(error) !== 'P1001') return throwError(() => error);
        return of(null).pipe(
          delay(2000),
          mergeMap(() => next.handle()),
        );
      }),
    );
  }
}
