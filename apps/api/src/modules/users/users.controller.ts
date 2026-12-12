import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto, page } from '../../common/dto/pagination.dto';
import type { Access } from '../../common/types/access.types';
import { AccessService } from '../rbac/access.service';
import { PERMISSIONS } from '../rbac/permissions';
import { UsersService } from './users.service';

class UsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string;
}

@ApiTags('users')
@ApiBearerAuth('access-token')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService, private readonly access: AccessService) {}

  @Get()
  @Permissions(PERMISSIONS.userRead)
  @ApiOperation({ summary: 'List platform users' })
  async list(@Query() q: UsersQueryDto, @Req() req: { access: Access }) {
    this.access.assertPlatform(req.access);
    const { data, total } = await this.users.list({
      search: q.search,
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }
}
