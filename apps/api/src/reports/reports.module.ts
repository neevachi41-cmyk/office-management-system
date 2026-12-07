import {
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role, TaskStatus } from '@prisma/client';
import { Response } from 'express';
import { getMonthBounds, isTaskOverdue, TaskStatus as SharedTaskStatus } from '@oms/shared';
import { AuthenticatedUser, CurrentUser, Roles } from '../common/decorators/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards/auth.guards';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getEmployeeMonthlyReport(
    actor: AuthenticatedUser,
    employeeId: string,
    monthParam?: string,
  ) {
    if (actor.role === Role.EMPLOYEE && actor.id !== employeeId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_REPORT',
        message: 'Employees can only view their own report',
      });
    }

    const employee = await this.prisma.user.findFirst({
      where: { id: employeeId, companyId: actor.companyId, deletedAt: null },
      select: { id: true, name: true, email: true, department: true, designation: true, role: true },
    });
    if (!employee) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Employee not found' });
    }

    const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : new Date().toISOString().slice(0, 7);
    const { start, end } = getMonthBounds(month);

    const tasks = await this.prisma.task.findMany({
      where: {
        companyId: actor.companyId,
        assignedTo: employeeId,
        deletedAt: null,
        OR: [
          { deadline: { gte: start, lte: end } },
          { startDate: { gte: start, lte: end } },
        ],
      },
      include: { links: { where: { deletedAt: null } } },
      orderBy: { deadline: 'asc' },
    });

    const completed = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const overdue = tasks.filter((t) =>
      isTaskOverdue(t.deadline, t.status as unknown as SharedTaskStatus),
    ).length;

    return {
      month,
      employee,
      summary: {
        total: tasks.length,
        completed,
        overdue,
        completionPercent: tasks.length ? Math.round((completed / tasks.length) * 100) : 0,
      },
      tasks,
    };
  }

  async getMonthlyReport(companyId: string, monthParam?: string) {
    const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : new Date().toISOString().slice(0, 7);
    const { start, end } = getMonthBounds(month);

    const tasks = await this.prisma.task.findMany({
      where: {
        companyId,
        deletedAt: null,
        OR: [
          { deadline: { gte: start, lte: end } },
          { startDate: { gte: start, lte: end } },
        ],
      },
      include: {
        assignee: { select: { id: true, name: true, email: true, role: true, department: true } },
        creator: { select: { id: true, name: true, email: true } },
        links: { where: { deletedAt: null }, take: 1 },
      },
      orderBy: { deadline: 'asc' },
    });

    return {
      month,
      total: tasks.length,
      completed: tasks.filter((t) => t.status === TaskStatus.COMPLETED).length,
      overdue: tasks.filter((t) =>
        isTaskOverdue(t.deadline, t.status as unknown as SharedTaskStatus),
      ).length,
      tasks,
    };
  }

  toCsv(
    tasks: Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      progressPercent: number;
      deadline: Date;
      assignee?: { name: string; role: string };
      links?: Array<{ driveUrl: string }>;
    }>,
  ): string {
    const header = 'Task ID,Title,Assignee,Role,Priority,Status,Progress %,Deadline,Drive Link\n';
    const rows = tasks
      .map((t) => {
        const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
        return [
          t.id,
          escape(t.title),
          escape(t.assignee?.name ?? ''),
          t.assignee?.role ?? '',
          t.priority,
          t.status,
          String(t.progressPercent),
          t.deadline.toISOString(),
          t.links?.[0]?.driveUrl ?? '',
        ].join(',');
      })
      .join('\n');
    return header + rows;
  }
}

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('employee/:id')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getEmployeeReport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query('month') month?: string,
  ) {
    return this.reportsService.getEmployeeMonthlyReport(user, id, month);
  }

  @Get('monthly')
  @Roles(Role.ADMIN)
  async getMonthlyReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query('month') month?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const report = await this.reportsService.getMonthlyReport(user.companyId, month);
    if (format === 'csv' && res) {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="oms-report-${report.month}.csv"`,
      );
      return this.reportsService.toCsv(report.tasks);
    }
    return report;
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
