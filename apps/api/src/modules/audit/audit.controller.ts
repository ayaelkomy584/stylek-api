import { Controller, Get, NotFoundException, Param, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { PERMISSIONS } from '../rbac/permissions';
import { AuditService } from './audit.service';
import { PaginationQueryDto, page } from '../../common/dto/pagination.dto';
import type { Access } from '../../common/types/access.types';

class AuditQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  entityType?: string;
}

@ApiTags('audit')
@ApiBearerAuth('access-token')
@Controller()
export class AuditController {
  constructor(
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('platform/audit-logs')
  @Permissions(PERMISSIONS.auditRead)
  @ApiOperation({ summary: 'Platform-wide audit trail' })
  async all(@Query() q: AuditQueryDto, @Req() req: { access: Access }) {
    // A business owner also holds audit.read, but only for their own branch.
    // The platform-wide trail is platform staff only.
    this.access.assertPlatform(req.access);
    const { data, total } = await this.audit.list({
      entityType: q.entityType,
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }

  @Get('branches/:branchId/audit-logs')
  @Permissions(PERMISSIONS.auditRead)
  @ApiOperation({ summary: 'Audit trail for one branch' })
  async forBranch(
    @Param('branchId') branchId: string,
    @Query() q: AuditQueryDto,
    @Req() req: { access: Access },
  ) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, businessId: true },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(req.access, branch);
    const { data, total } = await this.audit.list({
      branchId,
      entityType: q.entityType,
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }
}
