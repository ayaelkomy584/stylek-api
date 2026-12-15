import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ANY_PERMISSIONS_KEY, PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import type { Access } from '../types/access.types';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const anyOf = this.reflector.getAllAndOverride<string[]>(ANY_PERMISSIONS_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const hasRequired = !!required && required.length > 0;
    const hasAnyOf = !!anyOf && anyOf.length > 0;
    if (!hasRequired && !hasAnyOf) return true;

    const req = ctx.switchToHttp().getRequest();
    const access: Access | undefined = req.access;
    if (!access) {
      throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: 'No access context' });
    }
    if (hasRequired) {
      const missing = required!.filter((code) => !access.permissions.has(code));
      if (missing.length > 0) {
        throw new ForbiddenException({
          code: 'PERMISSION_DENIED',
          message: 'This account does not hold the required permission',
          details: { required, missing },
        });
      }
    }
    if (hasAnyOf && !anyOf!.some((code) => access.permissions.has(code))) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: 'This account does not hold the required permission',
        details: { required: anyOf, missing: anyOf },
      });
    }
    return true;
  }
}
