import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message: string | string[] = 'Unexpected error';
    // Arabic copy for the app when the throw site supplies it, so a refusal is
    // shown to the customer in their own words instead of a generic error.
    let messageAr: string | undefined;
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const b = body as Record<string, unknown>;
        message = (b.message as string | string[]) ?? exception.message;
        code = (b.code as string) ?? defaultCode(status);
        messageAr = typeof b.messageAr === 'string' ? b.messageAr : undefined;
        details = b.details;
      }
      if (Array.isArray(message)) {
        code = 'VALIDATION_FAILED';
        details = message;
        message = 'Request validation failed';
      }
    } else if (exception instanceof Error) {
      // A path or query id that is not a uuid is the caller's mistake, not ours:
      // Prisma refuses it with P2023 and it used to surface as a 500.
      const prismaCode = (exception as { code?: string }).code;
      if (prismaCode === 'P2023' || prismaCode === 'P2025') {
        status = prismaCode === 'P2025' ? HttpStatus.NOT_FOUND : HttpStatus.BAD_REQUEST;
        code = prismaCode === 'P2025' ? 'NOT_FOUND' : 'INVALID_ID';
        message = prismaCode === 'P2025' ? 'Not found' : 'That id is not valid';
      } else {
        this.logger.error(exception.message, exception.stack);
      }
    }

    res.status(status).json({
      error: {
        code,
        message,
        messageAr,
        details,
        requestId: (req as Request & { requestId?: string }).requestId,
        path: req.url,
        timestamp: new Date().toISOString(),
      },
    });
  }
}

function defaultCode(status: number): string {
  switch (status) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    default:
      return 'ERROR';
  }
}
