import { Body, Controller, Get, NotFoundException, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches, MinLength } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import type { Access } from '../../common/types/access.types';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';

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
    return this.auth.issue(user.id, { userAgent: req.headers['user-agent'], ip: req.ip });
  }

  @Public()
  @Get('config')
  @ApiOperation({
    summary: 'What this deployment allows, so a client draws only what works',
    description: 'demoLogin is true only when the demo route is actually enabled.',
  })
  config() {
    return { demoLogin: process.env.DEMO_LOGIN === 'true' };
  }

  @Public()
  @Post('demo-login')
  @ApiOperation({
    summary: 'Demo only: sign in a fixture account with one tap',
    description:
      'Available only when DEMO_LOGIN=true. It can sign in fixture accounts only (e-mail on @fixture.invalid), never a real user. Remove it before a real launch.',
  })
  async demoLogin(@Body() dto: DemoLoginDto, @Req() req: ReqMeta) {
    if (process.env.DEMO_LOGIN !== 'true') {
      throw new NotFoundException({ code: 'NOT_AVAILABLE', message: 'Not found' });
    }
    const phone = dto.phone ?? '+201000000001';
    const user = await this.prisma.user.findFirst({
      where: { phone, deletedAt: null, email: { endsWith: '@fixture.invalid' } },
    });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown demo user' });
    return this.auth.issue(user.id, { userAgent: req.headers['user-agent'], ip: req.ip });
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
    return this.auth.issue(user.id, { userAgent: req.headers['user-agent'], ip: req.ip });
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate a refresh token' })
  refresh(@Body() dto: RefreshDto, @Req() req: ReqMeta) {
    return this.auth.rotate(dto.refreshToken, { userAgent: req.headers['user-agent'], ip: req.ip });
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
    return {
      user: profile
        ? {
            ...profile,
            avatarUrl: profile.avatarUpdatedAt ? `/api/users/${profile.id}/avatar` : null,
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
