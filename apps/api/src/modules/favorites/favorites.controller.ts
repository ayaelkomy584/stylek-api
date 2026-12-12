import { Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { FavoritesService } from './favorites.service';

@ApiTags('favorites')
@ApiBearerAuth('access-token')
@Controller('favorites')
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Get()
  @ApiOperation({ summary: 'My favourite branches' })
  list(@CurrentUser() user: RequestUser) {
    return this.favorites.list(user.id);
  }

  @Post(':branchId')
  @ApiOperation({ summary: 'Add a branch to my favourites' })
  add(@CurrentUser() user: RequestUser, @Param('branchId') branchId: string) {
    return this.favorites.add(user.id, branchId);
  }

  @Delete(':branchId')
  @ApiOperation({ summary: 'Remove a branch from my favourites' })
  remove(@CurrentUser() user: RequestUser, @Param('branchId') branchId: string) {
    return this.favorites.remove(user.id, branchId);
  }
}
