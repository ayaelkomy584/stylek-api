import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AccessService } from '../../modules/rbac/access.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly access: AccessService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers?.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: 'Bearer token required' });
    }

    let payload: { sub?: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException({ code: 'AUTH_INVALID_TOKEN', message: 'Token invalid or expired' });
    }
    if (!payload.sub) {
      throw new UnauthorizedException({ code: 'AUTH_INVALID_TOKEN', message: 'Token has no subject' });
    }

    const access = await this.access.load(payload.sub);
    if (!access) {
      // Deleted or suspended since the token was signed. The signature is still
      // good, so this is the only place the account's current state is checked.
      throw new UnauthorizedException({ code: 'AUTH_ACCOUNT_INACTIVE', message: 'This account is no longer active' });
    }
    req.user = { id: payload.sub };
    req.access = access;
    return true;
  }
}
