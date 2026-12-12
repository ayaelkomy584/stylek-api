import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto, page } from '../../common/dto/pagination.dto';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { EmployeesService } from './employees.service';

class CreateEmployeeDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  titleAr?: string;

  @IsOptional()
  @IsBoolean()
  acceptsBookings?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID(undefined, { each: true })
  serviceIds?: string[];
}

@ApiTags('employees')
@ApiBearerAuth('access-token')
@Controller()
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get('branches/:branchId/employees')
  @Permissions(PERMISSIONS.employeeRead)
  @ApiOperation({ summary: 'Employees of one branch' })
  async list(
    @Param('branchId') branchId: string,
    @Query() q: PaginationQueryDto,
    @Req() req: { access: Access },
  ) {
    const { data, total } = await this.employees.list(req.access, branchId, {
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }

  @Post('branches/:branchId/employees')
  @Permissions(PERMISSIONS.employeeWrite)
  @ApiOperation({
    summary: 'Add an employee to a branch',
    description: 'When a userId is given, the branch employee role is granted inside the same transaction.',
  })
  create(
    @CurrentUser() user: RequestUser,
    @Param('branchId') branchId: string,
    @Body() dto: CreateEmployeeDto,
    @Req() req: { access: Access },
  ) {
    return this.employees.create(user.id, req.access, branchId, dto);
  }
}
