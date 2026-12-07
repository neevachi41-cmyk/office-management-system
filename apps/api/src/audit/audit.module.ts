import { Controller, Global, Injectable, Module, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { paginationQuerySchema } from '@oms/shared';
import { CurrentUser, AuthenticatedUser, Roles } from '../common/decorators/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards/auth.guards';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.module';

export interface LogActionParams {
  companyId: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ipAddress?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(params: LogActionParams) {
    return this.prisma.activityLog.create({
      data: {
        companyId: params.companyId,
        userId: params.userId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        before: params.before ? (params.before as object) : undefined,
        after: params.after ? (params.after as object) : undefined,
        ipAddress: params.ipAddress,
      },
    });
  }

  async findForCompany(companyId: string, page = 1, limit = 20, search?: string) {
    const where: Record<string, unknown> = {
      companyId,
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { action: { contains: search, mode: 'insensitive' } },
              { entityType: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.activityLog.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.activityLog.count({ where }),
    ]);

    return {
      data: items,
      message: 'Activity logs retrieved',
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}

@ApiTags('Audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Roles(Role.ADMIN)
  getCompanyAuditLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: { page: number; limit: number; search?: string },
  ) {
    return this.auditService.findForCompany(user.companyId, query.page, query.limit, query.search);
  }
}

@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
