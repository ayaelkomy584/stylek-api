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
 * The retry is limited to the two connection errors that mean the query never
 * reached the database (P1001, P1002). Every other failure, including a pool
 * timeout, is left alone.
 */
@Injectable()
export class ColdStartRetryInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{ method?: string }>();
    const isRead = request.method === 'GET';
    return next.handle().pipe(
      catchError((error) => {
        if (!isRead || !connectionErrorCode(error)) return throwError(() => error);
        return of(null).pipe(
          delay(2000),
          mergeMap(() => next.handle()),
        );
      }),
    );
  }
}
