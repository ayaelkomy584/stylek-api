import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, Max, Min } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../../common/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';

class NotificationsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;

  /** The created-at of the last row you already have, for the next page. */
  @IsOptional()
  @IsISO8601()
  before?: string;
}

@ApiTags('notifications')
@ApiBearerAuth('access-token')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'My notifications, newest first',
    description: 'Each row is a type and a data payload. The sentence is drawn by the app.',
  })
  list(@CurrentUser() user: RequestUser, @Query() q: NotificationsQueryDto) {
    return this.notifications.list(user.id, { limit: q.limit ?? 20, before: q.before });
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'How many of my notifications are unread' })
  async unread(@CurrentUser() user: RequestUser) {
    return { unread: await this.notifications.unreadCount(user.id) };
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark every notification I have as read' })
  readAll(@CurrentUser() user: RequestUser) {
    return this.notifications.markAllRead(user.id);
  }

  @Post(':id/read')
  @ApiOperation({ summary: 'Mark one of my notifications as read' })
  read(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.notifications.markRead(user.id, id);
  }
}
