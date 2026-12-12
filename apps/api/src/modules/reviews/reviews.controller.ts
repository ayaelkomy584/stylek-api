import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReviewStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto, page } from '../../common/dto/pagination.dto';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { ReviewsService } from './reviews.service';

class CreateReviewDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

class ModerateReviewDto {
  @IsEnum(ReviewStatus)
  status!: ReviewStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

@ApiTags('reviews')
@ApiBearerAuth('access-token')
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Post('bookings/:bookingId/review')
  @ApiOperation({
    summary: 'Review a completed booking',
    description: 'One review per booking, 1 to 5 stars, optional comment. The branch average is recomputed in the same transaction.',
  })
  create(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Body() dto: CreateReviewDto) {
    return this.reviews.createForBooking(user.id, bookingId, dto);
  }

  @Get('branches/:branchId/reviews')
  @Permissions(PERMISSIONS.branchRead)
  @ApiOperation({ summary: 'Reviews of one branch, including hidden ones for staff' })
  async list(@Param('branchId') branchId: string, @Query() q: PaginationQueryDto, @Req() req: { access: Access }) {
    const { data, total } = await this.reviews.listForBranch(req.access, branchId, {
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }

  @Patch('reviews/:reviewId/status')
  @Permissions(PERMISSIONS.reviewModerate)
  @ApiOperation({ summary: 'Hide or restore a comment without deleting the record' })
  moderate(
    @CurrentUser() user: RequestUser,
    @Param('reviewId') reviewId: string,
    @Body() dto: ModerateReviewDto,
    @Req() req: { access: Access },
  ) {
    return this.reviews.moderate(user.id, req.access, reviewId, dto.status, dto.reason);
  }
}
