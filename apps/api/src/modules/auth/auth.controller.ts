import { Body, Controller, ForbiddenException, Get, NotFoundException, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches, MinLength } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { PushService } from '../notifications/push/push.service';
import type { Access } from '../../common/types/access.types';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { clientIp } from '../../common/http/request-context';

class RefreshDto {
  @IsString()
  @MinLength(20)
  refreshToken!: string;
}

class RequestOtpDto {
  @IsString()
  @MinLength(7)
  phone!: string;
}

class VerifyOtpDto {
  @IsString()
  @MinLength(7)
  phone!: string;

  @IsString()
  @MinLength(4)
  code!: string;
}

class DevLoginDto {
  @IsString()
  @Matches(/^\+[0-9]{8,15}$/, { message: 'phone must be E.164' })
  phone!: string;
}

class DemoLoginDto {
  @IsOptional()
  @IsString()
  phone?: string;
}

class AppDemoLoginDto {
  @IsOptional()
  @IsString()
  phone?: string;
}

/**
 * The only accounts this route may ever sign in: the app's demo owner, demo
 * customer and demo employee. Hard-coded on purpose - a demo route that takes a
 * phone from the caller and looks it up is how the panel got opened.
 */
const APP_DEMO_PHONES = ['+201000000002', '+201000000003', '+201000000007'];

class DevTokenDto {
  @IsUUID()
  userId!: string;
}

type ReqMeta = { headers: Record<string, string | undefined>; ip?: string; access?: Access };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly otp: OtpService,
    private readonly push: PushService,
  ) {}

  @Public()
  @Post('otp/request')
  @ApiOperation({
    summary: 'Request a login code for a phone number',
    description:
      'The code is delivered by the configured free channel. With the console channel (development) the response also carries devCode so the app can show it on screen. No paid SMS provider is wired.',
  })
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.otp.request(dto.phone);
  }

  @Public()
  @Post('otp/verify')
  @ApiOperation({ summary: 'Exchange a login code for a token pair' })
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.otp.verify(dto.phone, dto.code);
  }

  @Public()
  @Post('dev-token')
  @ApiOperation({
    summary: 'Development only: exchange a user id for a token pair',
    description: 'Disabled unless ALLOW_DEV_AUTH=true and NODE_ENV is not production. The real phone OTP flow is phase 2.',
  })
  async devToken(@Body() dto: DevTokenDto, @Req() req: ReqMeta) {
    if (process.env.ALLOW_DEV_AUTH !== 'true' || process.env.NODE_ENV === 'production') {
      throw new NotFoundException({ code: 'NOT_AVAILABLE', message: 'Not found' });
    }
    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown user' });
    return this.auth.issue(user.id, { userAgent: req.headers['user-agent'], ip: clientIp(req) ?? req.ip });
  }

  @Public()
  @Post('app-demo-login')
  @ApiOperation({
    summary: 'Demo only: sign in one of the app demo accounts',
    description:
      'Enabled only when DEMO_APP_LOGIN=true. The phone must be on the fixed allowlist (demo owner, demo customer, demo employee), and an account holding any platform role is refused even if it were added.',
  })
  async appDemoLogin(@Body() dto: AppDemoLoginDto, @Req() req: ReqMeta) {
    // Production can never serve this route, whatever the environment says: a
    // demo session on a real business is a way in, not a convenience.
    if (process.env.NODE_ENV === 'production' || process.env.DEMO_APP_LOGIN !== 'true') {
      throw new NotFoundException({ code: 'NOT_AVAILABLE', message: 'Not found' });
    }
    const phone = dto.phone ?? '+201000000002';
    if (!APP_DEMO_PHONES.includes(phone)) {
      throw new ForbiddenException({
        code: 'DEMO_ACCOUNT_NOT_ALLOWED',
        message: 'This phone is not one of the demo accounts',
      });
    }
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user || user.deletedAt) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown demo user' });
    // Second lock, independent of the list above: no platform role can be minted here.
    const platformRole = await this.prisma.userRole.findFirst({
      where: { userId: user.id, role: { scope: 'platform' } },
      select: { id: true },
    });
    if (platformRole) {
      throw new ForbiddenException({
        code: 'DEMO_ACCOUNT_NOT_ALLOWED',
        message: 'A platform account can never be signed in through the demo route',
      });
    }
    return this.auth.issue(user.id, { userAgent: req.headers['user-agent'], ip: clientIp(req) ?? req.ip, method: 'app-demo' });
  }

  @Public()
  @Get('config')
  @ApiOperation({
    summary: 'What this deployment allows, so a client draws only what works',
    description: 'demoLogin is true only when the demo route is actually enabled.',
  })
  config() {
    return {
      demoLogin: process.env.NODE_ENV !== 'production' && process.env.DEMO_LOGIN === 'true',
      appDemoLogin: process.env.NODE_ENV !== 'production' && process.env.DEMO_APP_LOGIN === 'true',
      // Whether this deployment can actually reach FCM. The app asks instead of
      // assuming: a build with push compiled in still has to be told that the
      // server has a credential, and a build without one is told the truth too.
      pushConfigured: this.push.isConfigured(),
    };
  }

  @Public()
  @Post('demo-login')
  @ApiOperation({
    summary: 'Demo only: sign in a fixture account with one tap',
    description:
      'Available only when DEMO_LOGIN=true. It can sign in fixture accounts only (e-mail on @fixture.invalid), never a real user. Remove it before a real launch.',
  })
  async demoLogin(@Body() dto: DemoLoginDto, @Req() req: ReqMeta) {
    // Same rule as the app demo route: never in production.
    if (process.env.NODE_ENV === 'production' || process.env.DEMO_LOGIN !== 'true') {
      throw new NotFoundException({ code: 'NOT_AVAILABLE', message: 'Not found' });
    }
    const phone = dto.phone ?? '+201000000001';
    const user = await this.prisma.user.findFirst({
      where: { phone, deletedAt: null, email: { endsWith: '@fixture.invalid' } },
    });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown demo user' });
    return this.auth.issue(user.id, { userAgent: req.headers['user-agent'], ip: clientIp(req) ?? req.ip });
  }

  @Public()
  @Post('dev-login')
  @ApiOperation({
    summary: 'Development only: sign in with a phone number, no code',
    description: 'Disabled unless ALLOW_DEV_AUTH=true and NODE_ENV is not production. Used by the admin demo buttons.',
  })
  async devLogin(@Body() dto: DevLoginDto, @Req() req: ReqMeta) {
    if (process.env.ALLOW_DEV_AUTH !== 'true' || process.env.NODE_ENV === 'production') {
      throw new NotFoundException({ code: 'NOT_AVAILABLE', message: 'Not found' });
    }
    const user = await this.prisma.user.findFirst({ where: { phone: dto.phone, deletedAt: null } });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown user' });
    return this.auth.issue(user.id, { userAgent: req.headers['user-agent'], ip: clientIp(req) ?? req.ip });
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate a refresh token' })
  refresh(@Body() dto: RefreshDto, @Req() req: ReqMeta) {
    return this.auth.rotate(dto.refreshToken, { userAgent: req.headers['user-agent'], ip: clientIp(req) ?? req.ip });
  }

  @Public()
  @Post('logout')
  @ApiOperation({ summary: 'Revoke a refresh token family' })
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Current user with roles, scopes and permissions' })
  async me(@CurrentUser() user: RequestUser, @Req() req: { access: Access }) {
    const profile = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, phone: true, email: true, fullName: true, status: true, locale: true, createdAt: true, avatarUpdatedAt: true },
    });
    // Whether this account can be deleted right now, and why not if it cannot.
    // The account screen reads the session here, so it must not have to make a
    // second call for one boolean: same field, same values as /users/me.
    const ownedBusinesses = await this.prisma.business.count({ where: { ownerUserId: user.id } });
    return {
      user: profile
        ? {
            ...profile,
            avatarUrl: profile.avatarUpdatedAt ? `/api/users/${profile.id}/avatar` : null,
            accountDeletion: {
              allowed: ownedBusinesses === 0,
              reason: ownedBusinesses === 0 ? null : 'OWNS_BUSINESS',
            },
          }
        : null,
      roles: req.access.entries.map((e) => ({
        roleCode: e.roleCode,
        scope: e.scope,
        businessId: e.businessId,
        branchId: e.branchId,
      })),
      permissions: [...req.access.permissions].sort(),
    };
  }
}
