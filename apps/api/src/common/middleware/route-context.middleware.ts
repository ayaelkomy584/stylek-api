import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { runWithRoute } from '../prisma/connection-error';

/**
 * Records the route for the request in flight, so a connection retry deep in the
 * database layer can say which request needed it. Nothing here changes the
 * request or the response.
 */
@Injectable()
export class RouteContextMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    const route = `${req.method} ${req.originalUrl ?? req.url}`;
    runWithRoute(route, next);
  }
}
