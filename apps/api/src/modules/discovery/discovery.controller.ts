import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator';
import { DiscoveryService } from './discovery.service';

class DiscoveryQueryDto {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() area?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.1) @Max(100) radiusKm?: number;
  @IsOptional() @Type(() => Boolean) @IsBoolean() acceptingNow?: boolean;
  @IsOptional() @IsIn(['nearest', 'rating', 'price', 'newest']) sort?: 'nearest' | 'rating' | 'price' | 'newest';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number = 20;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number = 0;
}

class HomeQueryDto {
  @IsOptional() @Type(() => Number) @IsNumber() lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() lng?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20) limit?: number = 6;
}

@ApiTags('discovery')
@Controller('public')
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Public()
  @Get('home')
  @ApiOperation({ summary: 'Home sections: nearby, available now, top rated, newest, offers' })
  home(@Query() q: HomeQueryDto) {
    return this.discovery.home({ lat: q.lat, lng: q.lng, limit: q.limit ?? 6 });
  }

  @Public()
  @Get('top-rated')
  @ApiOperation({ summary: 'Top rated branches, best rating first, then most rated' })
  topRated(@Query() q: DiscoveryQueryDto) {
    return this.discovery.topRated({
      lat: q.lat,
      lng: q.lng,
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
  }

  @Public()
  @Get('offers')
  @ApiOperation({
    summary: 'Offers and ads feed',
    description: 'Text plus a price. No image is returned: offers never carry images.',
  })
  offers(@Query() q: DiscoveryQueryDto, @Query('branchId') branchId?: string) {
    return this.discovery.offersFeed({
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
      branchId: branchId || undefined,
    });
  }

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'Categories shown in the app' })
  categories() {
    return this.discovery.categories();
  }

  @Public()
  @Get('branches')
  @ApiOperation({
    summary: 'Search approved branches',
    description:
      'Only approved businesses with active branches appear. Send lat and lng and the list comes back nearest first with distanceMeters on each result; a branch with no coordinates sorts last. Sorts: nearest, rating, price, newest.',
  })
  search(@Query() q: DiscoveryQueryDto) {
    return this.discovery.search({
      q: q.q,
      category: q.category,
      city: q.city,
      area: q.area,
      lat: q.lat,
      lng: q.lng,
      radiusKm: q.radiusKm,
      acceptingNow: q.acceptingNow,
      sort: q.sort,
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
  }

  @Public()
  @Get('branches/:branchId')
  @ApiOperation({ summary: 'Public branch page: services, prices, hours, holidays, offers, rating' })
  branch(@Param('branchId') branchId: string, @Query() q: HomeQueryDto) {
    return this.discovery.branch(branchId, q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : undefined);
  }
}
