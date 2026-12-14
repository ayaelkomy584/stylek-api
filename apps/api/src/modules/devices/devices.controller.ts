import { Body, Controller, Delete, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PushService } from '../notifications/push/push.service';

class RegisterDeviceDto {
  @IsString()
  @Length(20, 400)
  token!: string;

  @IsIn(['android', 'ios', 'web'])
  platform!: 'android' | 'ios' | 'web';
}

@ApiTags('devices')
@ApiBearerAuth('access-token')
@Controller('devices')
export class DevicesController {
  constructor(private readonly prisma: PrismaService, private readonly push: PushService) {}

  @Post()
  @ApiOperation({
    summary: 'Register this phone for pushes',
    description:
      'Called on sign-in and on every launch while signed in. Registering the same token twice is safe: the row moves to the account that is signed in now, which is what happens when two people share a phone.',
  })
  async register(@CurrentUser() user: RequestUser, @Body() dto: RegisterDeviceDto) {
    const row = await this.prisma.deviceToken.upsert({
      where: { token: dto.token },
      update: { userId: user.id, platform: dto.platform, lastSeenAt: new Date(), failedAt: null },
      create: { userId: user.id, token: dto.token, platform: dto.platform },
      select: { id: true, platform: true, createdAt: true },
    });
    return { id: row.id, platform: row.platform, registered: true };
  }

  @Delete()
  @ApiOperation({ summary: 'Stop pushes to this phone' })
  async remove(@CurrentUser() user: RequestUser, @Body('token') token: string, @Query('token') queryToken?: string) {
    const value = token ?? queryToken;
    if (!value) return { removed: 0 };
    const result = await this.prisma.deviceToken.deleteMany({ where: { token: value, userId: user.id } });
    return { removed: result.count };
  }

  @Get()
  @ApiOperation({ summary: 'The phones this account has registered' })
  async list(@CurrentUser() user: RequestUser) {
    const rows = await this.prisma.deviceToken.findMany({
      where: { userId: user.id },
      select: { id: true, platform: true, createdAt: true, lastSeenAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return { data: rows, pushConfigured: this.push.isConfigured() };
  }
}
