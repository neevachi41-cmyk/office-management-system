import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role, TaskStatus } from '@prisma/client';
import {
  calculateCompletionPercent,
  getMonthBounds,
  isTaskOverdue,
  TaskStatus as SharedTaskStatus,
  toIsoDateKey,
} from '@oms/shared';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { PrismaService } from '../prisma/prisma.module';
import { RedisService } from '../redis/redis.module';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private computeBucketStats<
    T extends { status: TaskStatus; deadline: Date; completedAt: Date | null },
  >(tasks: T[]) {
    const now = new Date();
    const total = tasks.length;
    let completed = 0;
    let onTimeCompleted = 0;
    let inProgress = 0;
    let notStarted = 0;
    let underReview = 0;
    let overdue = 0;

    for (const t of tasks) {
      if (t.status === TaskStatus.COMPLETED) {
        completed++;
        if (t.completedAt && t.completedAt.getTime() <= t.deadline.getTime()) {
          onTimeCompleted++;
        }
      } else if (t.status === TaskStatus.UNDER_REVIEW) {
        underReview++;
      } else if (t.status === TaskStatus.STARTED || t.status === TaskStatus.IN_PROGRESS) {
        inProgress++;
      } else if (t.status === TaskStatus.NOT_STARTED || t.status === TaskStatus.ASSIGNED) {
        notStarted++;
      }

      if (isTaskOverdue(t.deadline, t.status as unknown as SharedTaskStatus, now)) {
        overdue++;
      }
    }

    const remaining = Math.max(0, total - completed);
    const completionPercent = calculateCompletionPercent(completed, total);
    const onTimePercent = calculateCompletionPercent(onTimeCompleted, completed);

    return {
      total,
      completed,
      inProgress,
      notStarted,
      underReview,
      overdue,
      remaining,
      completionPercent,
      onTimePercent,
    };
  }

  async getAdminSummary(companyId: string) {
    const cacheKey = `dashboard:${companyId}:admin:summary`;
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const [employees, internsCount, allTasks] = await Promise.all([
      this.prisma.user.findMany({
        where: { companyId, role: Role.EMPLOYEE, deletedAt: null },
        select: {
          id: true,
          companyId: true,
          role: true,
          parentId: true,
          name: true,
          email: true,
          phone: true,
          whatsappOptIn: true,
          emailOptIn: true,
          avatarUrl: true,
          department: true,
          designation: true,
          status: true,
          twoFactorEnabled: true,
          lastLoginAt: true,
          createdAt: true,
          subordinates: {
            where: { role: Role.INTERN, deletedAt: null },
            select: { id: true },
          },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.count({ where: { companyId, role: Role.INTERN, deletedAt: null } }),
      this.prisma.task.findMany({
        where: { companyId, deletedAt: null },
        select: {
          id: true,
          assignedTo: true,
          status: true,
          deadline: true,
          completedAt: true,
        },
      }),
    ]);

    const tasksByAssignee = new Map<string, typeof allTasks>();
    for (const t of allTasks) {
      const list = tasksByAssignee.get(t.assignedTo) ?? [];
      list.push(t);
      tasksByAssignee.set(t.assignedTo, list);
    }

    const employeeStats = employees.map((emp) => {
      const empTasks = tasksByAssignee.get(emp.id) ?? [];
      const stats = this.computeBucketStats(empTasks);
      const { subordinates, ...employeeSafe } = emp;
      return {
        employee: employeeSafe,
        ...stats,
        internsCount: subordinates.length,
      };
    });

    const overall = this.computeBucketStats(allTasks);
    const result = {
      totals: {
        employeesCount: employees.length,
        internsCount,
        totalTasks: overall.total,
        completedTasks: overall.completed,
        inProgressTasks: overall.inProgress,
        notStartedTasks: overall.notStarted,
        underReviewTasks: overall.underReview,
        overdueTasks: overall.overdue,
        completionPercent: overall.completionPercent,
      },
      employees: employeeStats,
    };

    await this.redis.setJson(cacheKey, result, 45);
    return result;
  }

  async getAdminEmployees(companyId: string) {
    const summary = (await this.getAdminSummary(companyId)) as { employees: unknown[] };
    return summary.employees;
  }

  async getAdminEmployeeDetail(companyId: string, employeeId: string) {
    const employee = await this.prisma.user.findFirst({
      where: { id: employeeId, companyId, role: Role.EMPLOYEE, deletedAt: null },
      select: {
        id: true,
        companyId: true,
        role: true,
        parentId: true,
        name: true,
        email: true,
        phone: true,
        whatsappOptIn: true,
        emailOptIn: true,
        avatarUrl: true,
        department: true,
        designation: true,
        status: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    if (!employee) {
      throw new NotFoundException({ code: 'EMPLOYEE_NOT_FOUND', message: 'Employee not found' });
    }

    const [employeeTasks, interns] = await Promise.all([
      this.prisma.task.findMany({
        where: { companyId, assignedTo: employeeId, deletedAt: null },
        include: {
          links: { where: { deletedAt: null } },
          creator: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: { deadline: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { companyId, role: Role.INTERN, parentId: employeeId, deletedAt: null },
        select: {
          id: true,
          companyId: true,
          role: true,
          parentId: true,
          name: true,
          email: true,
          phone: true,
          whatsappOptIn: true,
          emailOptIn: true,
          avatarUrl: true,
          department: true,
          designation: true,
          status: true,
          twoFactorEnabled: true,
          lastLoginAt: true,
          createdAt: true,
        },
      }),
    ]);

    const internIds = interns.map((i) => i.id);
    const internTasks = internIds.length
      ? await this.prisma.task.findMany({
          where: { companyId, assignedTo: { in: internIds }, deletedAt: null },
          include: {
            links: { where: { deletedAt: null } },
            creator: { select: { id: true, name: true, email: true, role: true } },
          },
          orderBy: { deadline: 'asc' },
        })
      : [];

    const empStats = this.computeBucketStats(employeeTasks);

    const internDetails = interns.map((intern) => {
      const iTasks = internTasks
        .filter((t) => t.assignedTo === intern.id)
        .map((t) => ({
          ...t,
          isOverdue: isTaskOverdue(t.deadline, t.status as unknown as SharedTaskStatus),
        }));
      const iStats = this.computeBucketStats(iTasks);
      return {
        intern,
        ...iStats,
        tasks: iTasks,
      };
    });

    return {
      stats: {
        employee,
        ...empStats,
        internsCount: interns.length,
      },
      interns: internDetails,
      tasks: employeeTasks.map((t) => ({
        ...t,
        isOverdue: isTaskOverdue(t.deadline, t.status as unknown as SharedTaskStatus),
      })),
    };
  }

  async getEmployeeSummary(actor: AuthenticatedUser) {
    const cacheKey = `dashboard:${actor.companyId}:employee:${actor.id}:summary`;
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const [ownTasks, interns] = await Promise.all([
      this.prisma.task.findMany({
        where: { companyId: actor.companyId, assignedTo: actor.id, deletedAt: null },
        select: { status: true, deadline: true, completedAt: true },
      }),
      this.prisma.user.findMany({
        where: { companyId: actor.companyId, role: Role.INTERN, parentId: actor.id, deletedAt: null },
        select: { id: true },
      }),
    ]);

    const internIds = interns.map((i) => i.id);
    const internTasks = internIds.length
      ? await this.prisma.task.findMany({
          where: { companyId: actor.companyId, assignedTo: { in: internIds }, deletedAt: null },
          select: { status: true, deadline: true, completedAt: true },
        })
      : [];

    const result = {
      ownTasks: this.computeBucketStats(ownTasks),
      internsStats: {
        totalInterns: interns.length,
        totalTasks: internTasks.length,
        ...this.computeBucketStats(internTasks),
      },
    };

    await this.redis.setJson(cacheKey, result, 45);
    return result;
  }

  async getEmployeeInternsDashboard(actor: AuthenticatedUser) {
    const interns = await this.prisma.user.findMany({
      where: { companyId: actor.companyId, role: Role.INTERN, parentId: actor.id, deletedAt: null },
      select: {
        id: true,
        companyId: true,
        role: true,
        parentId: true,
        name: true,
        email: true,
        phone: true,
        whatsappOptIn: true,
        emailOptIn: true,
        avatarUrl: true,
        department: true,
        designation: true,
        status: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
      },
      orderBy: { name: 'asc' },
    });

    const internIds = interns.map((i) => i.id);
    const tasks = internIds.length
      ? await this.prisma.task.findMany({
          where: { companyId: actor.companyId, assignedTo: { in: internIds }, deletedAt: null },
          select: { assignedTo: true, status: true, deadline: true, completedAt: true },
        })
      : [];

    return interns.map((intern) => {
      const iTasks = tasks.filter((t) => t.assignedTo === intern.id);
      return {
        intern,
        ...this.computeBucketStats(iTasks),
      };
    });
  }

  async getInternMonthlyDashboard(actor: AuthenticatedUser, monthParam?: string) {
    const now = new Date();
    const month =
      monthParam && /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const { start, end } = getMonthBounds(month);

    const tasks = await this.prisma.task.findMany({
      where: {
        companyId: actor.companyId,
        assignedTo: actor.id,
        deletedAt: null,
        OR: [
          { deadline: { gte: start, lte: end } },
          { startDate: { gte: start, lte: end } },
        ],
      },
      include: {
        creator: { select: { id: true, name: true, email: true, role: true } },
        assignee: {
          select: { id: true, name: true, email: true, role: true, parentId: true, department: true },
        },
        links: { where: { deletedAt: null } },
      },
      orderBy: { deadline: 'asc' },
    });

    const decorated = tasks.map((t) => ({
      ...t,
      isOverdue: isTaskOverdue(t.deadline, t.status as unknown as SharedTaskStatus, now),
    }));

    const stats = this.computeBucketStats(decorated);

    const statusOrder: TaskStatus[] = [
      TaskStatus.NOT_STARTED,
      TaskStatus.STARTED,
      TaskStatus.IN_PROGRESS,
      TaskStatus.UNDER_REVIEW,
      TaskStatus.COMPLETED,
      TaskStatus.ON_HOLD,
      TaskStatus.CANCELLED,
    ];

    const groupedByStatus = statusOrder
      .map((status) => ({
        status,
        tasks: decorated.filter((t) => t.status === status),
      }))
      .filter((g) => g.tasks.length > 0);

    const calendarDays: Record<
      string,
      { total: number; statuses: TaskStatus[]; hasOverdue: boolean }
    > = {};

    for (const task of decorated) {
      const key = toIsoDateKey(task.deadline);
      if (!calendarDays[key]) {
        calendarDays[key] = { total: 0, statuses: [], hasOverdue: false };
      }
      calendarDays[key].total++;
      if (!calendarDays[key].statuses.includes(task.status)) {
        calendarDays[key].statuses.push(task.status);
      }
      if (task.isOverdue) {
        calendarDays[key].hasOverdue = true;
      }
    }

    return {
      month,
      ...stats,
      tasks: decorated,
      groupedByStatus,
      calendarDays,
    };
  }

  async getActivityFeed(actor: AuthenticatedUser, page = 1, limit = 25) {
    let where: Record<string, unknown> = { companyId: actor.companyId, deletedAt: null };

    if (actor.role === Role.INTERN) {
      where = { ...where, userId: actor.id };
    } else if (actor.role === Role.EMPLOYEE) {
      const interns = await this.prisma.user.findMany({
        where: { companyId: actor.companyId, parentId: actor.id, deletedAt: null },
        select: { id: true },
      });
      const visibleIds = [actor.id, ...interns.map((i) => i.id)];
      where = { ...where, userId: { in: visibleIds } };
    } else if (actor.role !== Role.ADMIN) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Invalid role' });
    }

    const [items, total] = await Promise.all([
      this.prisma.activityLog.findMany({
        where,
        include: { user: { select: { id: true, name: true, role: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.activityLog.count({ where }),
    ]);

    return {
      data: items,
      message: 'Activity feed retrieved',
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}
