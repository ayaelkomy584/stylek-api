import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';

/**
 * A small in-memory ceiling for the two endpoints anybody on the internet can
 * call with no account: the guest booking and the queue ticket. It keeps one
 * address from filling a branch's day with fake bookings, and from mining phone
 * numbers through the page. Per-process on purpose: the free service runs one
 * instance, and a limiter that needs no shared store cannot fail closed on us.
 */
@Injectable()
export class PublicRateLimitGuard implements CanActivate {
  private static readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const ip = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const key = `${req.method}:${req.baseUrl}${req.path}:${ip}`;
    const now = Date.now();
    const window = PublicRateLimitGuard.hits.get(key)?.filter((at) => now - at < this.windowMs) ?? [];
    if (window.length >= this.limit) {
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Too many requests from here. Try again in a few minutes.',
          details: { windowSeconds: Math.round(this.windowMs / 1000) },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    window.push(now);
    PublicRateLimitGuard.hits.set(key, window);
    // Keep the map from growing without bound on a long-lived process.
    if (PublicRateLimitGuard.hits.size > 5000) {
      for (const [k, v] of PublicRateLimitGuard.hits) {
        if (!v.some((at) => now - at < this.windowMs)) PublicRateLimitGuard.hits.delete(k);
      }
    }
    return true;
  }
}
