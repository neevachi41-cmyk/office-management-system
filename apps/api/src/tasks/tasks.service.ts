import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Role,
  TaskLinkType,
  TaskPriority,
  TaskStatus,
  TaskUpdateType,
} from '@prisma/client';
import {
  ASSIGNER_ONLY_STATUSES,
  canTransitionStatus,
  getMonthBounds,
  isTaskOverdue,
  isValidGoogleDriveUrl,
  TaskStatus as SharedTaskStatus,
} from '@oms/shared';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { DomainEventsService } from '../common/events/domain-events';
import { PrismaService } from '../prisma/prisma.module';
import { RedisService } from '../redis/redis.module';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly redis: RedisService,
    private readonly events: DomainEventsService,
  ) {}

  private readonly taskInclude = {
    creator: { select: { id: true, name: true, email: true, role: true } },
    assignee: {
      select: { id: true, name: true, email: true, role: true, parentId: true, department: true },
    },
    links: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' as const } },
    checklists: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' as const } },
    attachments: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' as const } },
  };

  private decorateTask<T extends { deadline: Date; status: TaskStatus }>(task: T) {
    return {
      ...task,
      isOverdue: isTaskOverdue(task.deadline, task.status as unknown as SharedTaskStatus),
    };
  }

  private async invalidateDashboardCache(companyId: string) {
    await this.redis.delByPrefix(`dashboard:${companyId}:`);
  }

  private assertCanReadTask(
    actor: AuthenticatedUser,
    task: { createdBy: string; assignedTo: string; assignee: { parentId: string | null } },
  ) {
    if (actor.role === Role.ADMIN) return;
    if (actor.role === Role.INTERN) {
      if (task.assignedTo !== actor.id) {
        throw new ForbiddenException({ code: 'FORBIDDEN_TASK', message: 'You can only view your own tasks' });
      }
      return;
    }
    if (actor.role === Role.EMPLOYEE) {
      const isOwnTask = task.assignedTo === actor.id || task.createdBy === actor.id;
      const isMyInternTask = task.assignee.parentId === actor.id;
      if (!isOwnTask && !isMyInternTask) {
        throw new ForbiddenException({
          code: 'FORBIDDEN_TASK',
          message: 'You can only view your tasks and your interns tasks',
        });
      }
    }
  }

  private async validateAssignmentTarget(actor: AuthenticatedUser, assignedTo: string) {
    if (actor.role === Role.INTERN) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ASSIGNMENT',
        message: 'Interns cannot assign tasks',
      });
    }

    const assignee = await this.prisma.user.findFirst({
      where: {
        id: assignedTo,
        companyId: actor.companyId,
        deletedAt: null,
        status: 'ACTIVE',
      },
    });

    if (!assignee) {
      throw new NotFoundException({ code: 'ASSIGNEE_NOT_FOUND', message: 'Assignee not found' });
    }

    if (actor.role === Role.ADMIN && assignee.role !== Role.EMPLOYEE) {
      throw new UnprocessableEntityException({
        code: 'INVALID_HIERARCHY_ASSIGNMENT',
        message: 'Admin can assign tasks only to Employees',
      });
    }

    if (actor.role === Role.EMPLOYEE) {
      if (assignee.role !== Role.INTERN || assignee.parentId !== actor.id) {
        throw new UnprocessableEntityException({
          code: 'INVALID_HIERARCHY_ASSIGNMENT',
          message: 'Employees can assign tasks only to their own interns',
        });
      }
    }

    return assignee;
  }

  async createTask(
    actor: AuthenticatedUser,
    input: {
      title: string;
      description: string;
      priority: TaskPriority;
      assignedTo: string;
      startDate: string;
      deadline: string;
      driveUrl: string;
      driveLabel?: string;
      additionalLinks?: Array<{ label: string; driveUrl: string; type: TaskLinkType }>;
      tags?: string[];
      parentTaskId?: string;
      recurrenceRule?: string;
      checklist?: string[];
    },
    ipAddress?: string,
  ) {
    if (!isValidGoogleDriveUrl(input.driveUrl)) {
      throw new UnprocessableEntityException({
        code: 'INVALID_DRIVE_URL',
        message: 'Task Details Link must be a valid Google Drive or Docs URL',
      });
    }

    const startDate = new Date(input.startDate);
    const deadline = new Date(input.deadline);

    if (deadline.getTime() <= startDate.getTime()) {
      throw new UnprocessableEntityException({
        code: 'INVALID_DATES',
        message: 'Deadline must be after start date',
      });
    }

    // Start date cannot be in the past unless Admin override
    const todayFloor = new Date();
    todayFloor.setHours(0, 0, 0, 0);
    if (actor.role !== Role.ADMIN && startDate.getTime() < todayFloor.getTime()) {
      throw new UnprocessableEntityException({
        code: 'PAST_START_DATE',
        message: 'Start date cannot be in the past',
      });
    }

    const assignee = await this.validateAssignmentTarget(actor, input.assignedTo);

    const task = await this.prisma.task.create({
      data: {
        companyId: actor.companyId,
        title: input.title,
        description: input.description,
        priority: input.priority ?? TaskPriority.MEDIUM,
        status: TaskStatus.NOT_STARTED,
        progressPercent: 0,
        createdBy: actor.id,
        assignedTo: assignee.id,
        startDate,
        deadline,
        tags: input.tags ?? [],
        parentTaskId: input.parentTaskId ?? null,
        recurrenceRule: input.recurrenceRule ?? null,
        links: {
          create: [
            {
              label: input.driveLabel ?? 'Task Details',
              driveUrl: input.driveUrl,
              type: TaskLinkType.DETAILS,
              addedBy: actor.id,
            },
            ...(input.additionalLinks ?? []).map((l) => ({
              label: l.label,
              driveUrl: l.driveUrl,
              type: l.type ?? TaskLinkType.DETAILS,
              addedBy: actor.id,
            })),
          ],
        },
        checklists: input.checklist?.length
          ? { create: input.checklist.map((text) => ({ text, isDone: false })) }
          : undefined,
        updates: {
          create: {
            userId: actor.id,
            type: TaskUpdateType.STATUS_CHANGE,
            oldValue: TaskStatus.CREATED,
            newValue: TaskStatus.NOT_STARTED,
            message: `Task assigned to ${assignee.name}`,
          },
        },
      },
      include: this.taskInclude,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_CREATED',
      entityType: 'TASK',
      entityId: task.id,
      after: {
        title: task.title,
        assignedTo: assignee.id,
        deadline: task.deadline,
        driveUrl: input.driveUrl,
      },
      ipAddress,
    });

    await this.invalidateDashboardCache(actor.companyId);

    this.events.emit({
      type: 'TaskAssigned',
      companyId: actor.companyId,
      taskId: task.id,
      actorId: actor.id,
      actorRole: actor.role,
      assigneeId: assignee.id,
      assigneeRole: assignee.role,
      assigneeParentId: assignee.parentId,
    });

    return this.decorateTask(task);
  }

  async listTasks(
    actor: AuthenticatedUser,
    query: {
      page: number;
      limit: number;
      search?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      assignedTo?: string;
      month?: string;
      overdue?: boolean;
      startDateFrom?: string;
      deadlineTo?: string;
      sortBy: 'deadline' | 'createdAt' | 'priority' | 'status' | 'progressPercent';
      sortOrder: 'asc' | 'desc';
    },
  ) {
    const andConditions: Record<string, unknown>[] = [
      { companyId: actor.companyId, deletedAt: null },
    ];

    if (actor.role === Role.INTERN) {
      andConditions.push({ assignedTo: actor.id });
    } else if (actor.role === Role.EMPLOYEE) {
      andConditions.push({
        OR: [
          { assignedTo: actor.id },
          { createdBy: actor.id },
          { assignee: { parentId: actor.id } },
        ],
      });
    }

    if (query.search) {
      andConditions.push({
        OR: [
          { title: { contains: query.search, mode: 'insensitive' } },
          { description: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.status) andConditions.push({ status: query.status });
    if (query.priority) andConditions.push({ priority: query.priority });
    if (query.assignedTo) andConditions.push({ assignedTo: query.assignedTo });

    if (query.month) {
      const { start, end } = getMonthBounds(query.month);
      andConditions.push({
        OR: [
          { deadline: { gte: start, lte: end } },
          { startDate: { gte: start, lte: end } },
        ],
      });
    }
    if (query.startDateFrom) {
      andConditions.push({ startDate: { gte: new Date(query.startDateFrom) } });
    }
    if (query.deadlineTo) {
      andConditions.push({ deadline: { lte: new Date(query.deadlineTo) } });
    }
    if (query.overdue === true) {
      andConditions.push({
        deadline: { lt: new Date() },
        status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
      });
    }

    const where = { AND: andConditions };
    const [items, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        include: this.taskInclude,
        orderBy: { [query.sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      data: items.map((t) => this.decorateTask(t)),
      message: 'Tasks retrieved',
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getTaskById(actor: AuthenticatedUser, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: {
        ...this.taskInclude,
        updates: {
          where: { deletedAt: null },
          include: {
            user: { select: { id: true, name: true, role: true, avatarUrl: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    this.assertCanReadTask(actor, task);
    return this.decorateTask(task);
  }

  async updateTask(
    actor: AuthenticatedUser,
    taskId: string,
    input: {
      title?: string;
      description?: string;
      priority?: TaskPriority;
      startDate?: string;
      deadline?: string;
      tags?: string[];
      recurrenceRule?: string | null;
    },
    ipAddress?: string,
  ) {
    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { id: true, role: true, parentId: true } } },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }

    if (actor.role !== Role.ADMIN && existing.createdBy !== actor.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_TASK_EDIT',
        message: 'Only the task assigner or Admin can edit task details',
      });
    }

    const nextStart = input.startDate ? new Date(input.startDate) : existing.startDate;
    const nextDeadline = input.deadline ? new Date(input.deadline) : existing.deadline;
    if (nextDeadline.getTime() <= nextStart.getTime()) {
      throw new UnprocessableEntityException({
        code: 'INVALID_DATES',
        message: 'Deadline must be after start date',
      });
    }

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.startDate !== undefined ? { startDate: nextStart } : {}),
        ...(input.deadline !== undefined ? { deadline: nextDeadline } : {}),
        ...(input.tags !== undefined ? { tags: input.tags } : {}),
        ...(input.recurrenceRule !== undefined ? { recurrenceRule: input.recurrenceRule } : {}),
      },
      include: this.taskInclude,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_UPDATED',
      entityType: 'TASK',
      entityId: taskId,
      before: { title: existing.title, deadline: existing.deadline, priority: existing.priority },
      after: { title: updated.title, deadline: updated.deadline, priority: updated.priority },
      ipAddress,
    });

    await this.invalidateDashboardCache(actor.companyId);

    this.events.emit({
      type: 'TaskUpdated',
      companyId: actor.companyId,
      taskId: updated.id,
      actorId: actor.id,
      actorRole: actor.role,
      assigneeId: existing.assignee.id,
      assigneeRole: existing.assignee.role,
      assigneeParentId: existing.assignee.parentId,
      creatorId: existing.createdBy,
    });

    return this.decorateTask(updated);
  }

  async deleteTask(actor: AuthenticatedUser, taskId: string, ipAddress?: string) {
    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    if (actor.role !== Role.ADMIN && existing.createdBy !== actor.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_TASK_DELETE',
        message: 'Only the assigner or Admin can delete a task',
      });
    }

    await this.prisma.task.update({
      where: { id: taskId },
      data: { deletedAt: new Date() },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_DELETED',
      entityType: 'TASK',
      entityId: taskId,
      before: { title: existing.title, status: existing.status },
      ipAddress,
    });

    await this.invalidateDashboardCache(actor.companyId);
    return { deleted: true };
  }

  async updateStatus(
    actor: AuthenticatedUser,
    taskId: string,
    input: {
      status: TaskStatus;
      comment?: string;
      submissionDriveUrl?: string;
      submissionLabel?: string;
      progressPercent?: number;
    },
    ipAddress?: string,
  ) {
    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { id: true, role: true, parentId: true } } },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }

    this.assertCanReadTask(actor, existing);

    const isAssignerOrAdmin = actor.role === Role.ADMIN || existing.createdBy === actor.id;
    const isAssignee = existing.assignedTo === actor.id;

    if (!isAssignerOrAdmin && !isAssignee) {
      throw new ForbiddenException({ code: 'FORBIDDEN_STATUS', message: 'Cannot modify this task status' });
    }

    if (
      ASSIGNER_ONLY_STATUSES.has(input.status as unknown as SharedTaskStatus) &&
      !isAssignerOrAdmin
    ) {
      throw new ForbiddenException({
        code: 'ASSIGNER_ONLY_STATUS',
        message: `Only the task assigner or Admin can set status to ${input.status}`,
      });
    }

    if (
      !canTransitionStatus(
        existing.status as unknown as SharedTaskStatus,
        input.status as unknown as SharedTaskStatus,
      )
    ) {
      throw new UnprocessableEntityException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Cannot transition task from ${existing.status} to ${input.status}`,
      });
    }

    if (input.submissionDriveUrl && !isValidGoogleDriveUrl(input.submissionDriveUrl)) {
      throw new UnprocessableEntityException({
        code: 'INVALID_DRIVE_URL',
        message: 'Submission link must be a valid Google Drive or Docs URL',
      });
    }

    const nextProgress =
      input.progressPercent !== undefined
        ? input.progressPercent
        : input.status === TaskStatus.COMPLETED
          ? 100
          : input.status === TaskStatus.UNDER_REVIEW
            ? Math.max(existing.progressPercent, 90)
            : input.status === TaskStatus.STARTED
              ? Math.max(existing.progressPercent, 10)
              : existing.progressPercent;

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        status: input.status,
        progressPercent: nextProgress,
        startedAt:
          !existing.startedAt &&
          (input.status === TaskStatus.STARTED || input.status === TaskStatus.IN_PROGRESS)
            ? new Date()
            : existing.startedAt,
        completedAt: input.status === TaskStatus.COMPLETED ? new Date() : existing.completedAt,
        updates: {
          create: {
            userId: actor.id,
            type: TaskUpdateType.STATUS_CHANGE,
            oldValue: existing.status,
            newValue: input.status,
            message: input.comment ?? `Status changed to ${input.status}`,
          },
        },
        ...(input.submissionDriveUrl
          ? {
              links: {
                create: {
                  label: input.submissionLabel ?? 'Completed Work Submission',
                  driveUrl: input.submissionDriveUrl,
                  type: TaskLinkType.SUBMISSION,
                  addedBy: actor.id,
                },
              },
            }
          : {}),
      },
      include: this.taskInclude,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_STATUS_CHANGED',
      entityType: 'TASK',
      entityId: taskId,
      before: { status: existing.status, progressPercent: existing.progressPercent },
      after: { status: updated.status, progressPercent: updated.progressPercent },
      ipAddress,
    });

    await this.invalidateDashboardCache(actor.companyId);

    const eventType =
      input.status === TaskStatus.STARTED
        ? 'TaskStarted'
        : input.status === TaskStatus.COMPLETED
          ? 'TaskCompleted'
          : 'TaskUpdated';

    this.events.emit({
      type: eventType,
      companyId: actor.companyId,
      taskId: updated.id,
      actorId: actor.id,
      actorRole: actor.role,
      assigneeId: existing.assignee.id,
      assigneeRole: existing.assignee.role,
      assigneeParentId: existing.assignee.parentId,
      creatorId: existing.createdBy,
      oldStatus: existing.status,
      newStatus: updated.status,
      progressPercent: updated.progressPercent,
      comment: input.comment,
    });

    return this.decorateTask(updated);
  }

  async updateProgress(
    actor: AuthenticatedUser,
    taskId: string,
    progressPercent: number,
    comment?: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { id: true, role: true, parentId: true } } },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    this.assertCanReadTask(actor, existing);

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        progressPercent,
        updates: {
          create: {
            userId: actor.id,
            type: TaskUpdateType.PROGRESS,
            oldValue: String(existing.progressPercent),
            newValue: String(progressPercent),
            message: comment ?? `Progress updated to ${progressPercent}%`,
          },
        },
      },
      include: this.taskInclude,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_PROGRESS_UPDATED',
      entityType: 'TASK',
      entityId: taskId,
      before: { progressPercent: existing.progressPercent },
      after: { progressPercent },
      ipAddress,
    });

    await this.invalidateDashboardCache(actor.companyId);

    this.events.emit({
      type: 'TaskUpdated',
      companyId: actor.companyId,
      taskId: updated.id,
      actorId: actor.id,
      actorRole: actor.role,
      assigneeId: existing.assignee.id,
      assigneeRole: existing.assignee.role,
      assigneeParentId: existing.assignee.parentId,
      creatorId: existing.createdBy,
      progressPercent,
      comment,
    });

    return this.decorateTask(updated);
  }

  async reassignTask(
    actor: AuthenticatedUser,
    taskId: string,
    assignedTo: string,
    comment?: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    if (actor.role !== Role.ADMIN && existing.createdBy !== actor.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_REASSIGN',
        message: 'Only the assigner or Admin can reassign this task',
      });
    }

    const nextAssignee = await this.validateAssignmentTarget(actor, assignedTo);

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        assignedTo: nextAssignee.id,
        updates: {
          create: {
            userId: actor.id,
            type: TaskUpdateType.COMMENT,
            oldValue: existing.assignedTo,
            newValue: nextAssignee.id,
            message: comment ?? `Task reassigned to ${nextAssignee.name}`,
          },
        },
      },
      include: this.taskInclude,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_REASSIGNED',
      entityType: 'TASK',
      entityId: taskId,
      before: { assignedTo: existing.assignedTo },
      after: { assignedTo: nextAssignee.id },
      ipAddress,
    });

    await this.invalidateDashboardCache(actor.companyId);

    this.events.emit({
      type: 'TaskAssigned',
      companyId: actor.companyId,
      taskId: updated.id,
      actorId: actor.id,
      actorRole: actor.role,
      assigneeId: nextAssignee.id,
      assigneeRole: nextAssignee.role,
      assigneeParentId: nextAssignee.parentId,
    });

    return this.decorateTask(updated);
  }

  async addLink(
    actor: AuthenticatedUser,
    taskId: string,
    input: { label: string; driveUrl: string; type: TaskLinkType },
    ipAddress?: string,
  ) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { parentId: true } } },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    this.assertCanReadTask(actor, task);

    if (!isValidGoogleDriveUrl(input.driveUrl)) {
      throw new UnprocessableEntityException({
        code: 'INVALID_DRIVE_URL',
        message: 'Only Google Drive or Google Docs URLs are permitted',
      });
    }

    const link = await this.prisma.taskLink.create({
      data: {
        taskId,
        label: input.label,
        driveUrl: input.driveUrl,
        type: input.type ?? TaskLinkType.DETAILS,
        addedBy: actor.id,
      },
    });

    await this.prisma.taskUpdate.create({
      data: {
        taskId,
        userId: actor.id,
        type: TaskUpdateType.LINK_CHANGE,
        newValue: input.driveUrl,
        message: `Added ${link.type} link: ${link.label}`,
      },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_LINK_ADDED',
      entityType: 'TASK',
      entityId: taskId,
      after: { linkId: link.id, label: link.label, driveUrl: link.driveUrl, type: link.type },
      ipAddress,
    });

    return link;
  }

  async deleteLink(actor: AuthenticatedUser, taskId: string, linkId: string, ipAddress?: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }

    const link = await this.prisma.taskLink.findFirst({
      where: { id: linkId, taskId, deletedAt: null },
    });
    if (!link) {
      throw new NotFoundException({ code: 'LINK_NOT_FOUND', message: 'Task link not found' });
    }

    if (actor.role !== Role.ADMIN && task.createdBy !== actor.id && link.addedBy !== actor.id) {
      throw new ForbiddenException({ code: 'FORBIDDEN_LINK_DELETE', message: 'Cannot remove this link' });
    }

    await this.prisma.taskLink.update({
      where: { id: linkId },
      data: { deletedAt: new Date() },
    });

    await this.prisma.taskUpdate.create({
      data: {
        taskId,
        userId: actor.id,
        type: TaskUpdateType.LINK_CHANGE,
        oldValue: link.driveUrl,
        message: `Removed link: ${link.label}`,
      },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_LINK_DELETED',
      entityType: 'TASK',
      entityId: taskId,
      before: { label: link.label, driveUrl: link.driveUrl },
      ipAddress,
    });

    return { deleted: true };
  }

  async addComment(actor: AuthenticatedUser, taskId: string, message: string, ipAddress?: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { id: true, role: true, parentId: true } } },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    this.assertCanReadTask(actor, task);

    const update = await this.prisma.taskUpdate.create({
      data: {
        taskId,
        userId: actor.id,
        type: TaskUpdateType.COMMENT,
        message,
      },
      include: {
        user: { select: { id: true, name: true, role: true, avatarUrl: true } },
      },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_COMMENTED',
      entityType: 'TASK',
      entityId: taskId,
      after: { message },
      ipAddress,
    });

    this.events.emit({
      type: 'TaskCommented',
      companyId: actor.companyId,
      taskId,
      actorId: actor.id,
      actorRole: actor.role,
      assigneeId: task.assignee.id,
      assigneeRole: task.assignee.role,
      assigneeParentId: task.assignee.parentId,
      creatorId: task.createdBy,
      message,
    });

    return update;
  }

  async getTaskActivity(actor: AuthenticatedUser, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { parentId: true } } },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    this.assertCanReadTask(actor, task);

    return this.prisma.taskUpdate.findMany({
      where: { taskId, deletedAt: null },
      include: { user: { select: { id: true, name: true, role: true, avatarUrl: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async approveTask(actor: AuthenticatedUser, taskId: string, comment?: string, ipAddress?: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { id: true, role: true, parentId: true } } },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    if (actor.role !== Role.ADMIN && task.createdBy !== actor.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_APPROVE',
        message: 'Only the task assigner or Admin can approve tasks',
      });
    }
    if (task.status !== TaskStatus.UNDER_REVIEW) {
      throw new UnprocessableEntityException({
        code: 'NOT_UNDER_REVIEW',
        message: 'Only tasks in UNDER_REVIEW status can be approved',
      });
    }

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        status: TaskStatus.COMPLETED,
        progressPercent: 100,
        completedAt: new Date(),
        updates: {
          create: {
            userId: actor.id,
            type: TaskUpdateType.STATUS_CHANGE,
            oldValue: TaskStatus.UNDER_REVIEW,
            newValue: TaskStatus.COMPLETED,
            message: comment ?? 'Work approved and marked Completed',
          },
        },
      },
      include: this.taskInclude,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_APPROVED',
      entityType: 'TASK',
      entityId: taskId,
      after: { status: TaskStatus.COMPLETED, comment },
      ipAddress,
    });

    await this.invalidateDashboardCache(actor.companyId);

    this.events.emit({
      type: 'TaskApproved',
      companyId: actor.companyId,
      taskId: updated.id,
      actorId: actor.id,
      actorRole: actor.role,
      assigneeId: task.assignee.id,
      assigneeRole: task.assignee.role,
      assigneeParentId: task.assignee.parentId,
      creatorId: task.createdBy,
      oldStatus: TaskStatus.UNDER_REVIEW,
      newStatus: TaskStatus.COMPLETED,
      comment,
    });

    return this.decorateTask(updated);
  }

  async rejectTask(actor: AuthenticatedUser, taskId: string, comment: string, ipAddress?: string) {
    if (!comment || comment.trim().length < 3) {
      throw new BadRequestException({
        code: 'COMMENT_REQUIRED',
        message: 'A rejection comment is required',
      });
    }

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { id: true, role: true, parentId: true } } },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    if (actor.role !== Role.ADMIN && task.createdBy !== actor.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_REJECT',
        message: 'Only the task assigner or Admin can reject tasks',
      });
    }
    if (task.status !== TaskStatus.UNDER_REVIEW) {
      throw new UnprocessableEntityException({
        code: 'NOT_UNDER_REVIEW',
        message: 'Only tasks in UNDER_REVIEW status can be rejected',
      });
    }

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        status: TaskStatus.IN_PROGRESS,
        updates: {
          create: {
            userId: actor.id,
            type: TaskUpdateType.STATUS_CHANGE,
            oldValue: TaskStatus.UNDER_REVIEW,
            newValue: TaskStatus.IN_PROGRESS,
            message: `Rejected: ${comment}`,
          },
        },
      },
      include: this.taskInclude,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'TASK_REJECTED',
      entityType: 'TASK',
      entityId: taskId,
      after: { status: TaskStatus.IN_PROGRESS, comment },
      ipAddress,
    });

    await this.invalidateDashboardCache(actor.companyId);

    this.events.emit({
      type: 'TaskRejected',
      companyId: actor.companyId,
      taskId: updated.id,
      actorId: actor.id,
      actorRole: actor.role,
      assigneeId: task.assignee.id,
      assigneeRole: task.assignee.role,
      assigneeParentId: task.assignee.parentId,
      creatorId: task.createdBy,
      oldStatus: TaskStatus.UNDER_REVIEW,
      newStatus: TaskStatus.IN_PROGRESS,
      comment,
    });

    return this.decorateTask(updated);
  }

  async toggleChecklistItem(actor: AuthenticatedUser, taskId: string, itemId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, companyId: actor.companyId, deletedAt: null },
      include: { assignee: { select: { id: true, role: true, parentId: true } } },
    });
    if (!task) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    this.assertCanReadTask(actor, task);

    const item = await this.prisma.taskChecklist.findFirst({
      where: { id: itemId, taskId, deletedAt: null },
    });
    if (!item) {
      throw new NotFoundException({ code: 'CHECKLIST_NOT_FOUND', message: 'Checklist item not found' });
    }

    await this.prisma.taskChecklist.update({
      where: { id: itemId },
      data: { isDone: !item.isDone },
    });

    // Auto-compute progress from checklists if items exist
    const allItems = await this.prisma.taskChecklist.findMany({
      where: { taskId, deletedAt: null },
    });
    const doneCount = allItems.filter((i) => i.isDone).length;
    const progressPercent = allItems.length > 0 ? Math.round((doneCount / allItems.length) * 100) : task.progressPercent;

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: { progressPercent },
      include: this.taskInclude,
    });

    await this.invalidateDashboardCache(actor.companyId);
    return this.decorateTask(updated);
  }
}
