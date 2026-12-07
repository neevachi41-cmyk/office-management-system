import { Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  NotificationChannel,
  NotificationStatus,
  ReminderType,
  Role,
  TaskStatus,
} from '@prisma/client';
import { Job, Queue, Worker } from 'bullmq';
import {
  NotificationsService,
  resolveNotificationRecipients,
} from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.module';
import { RedisService } from '../redis/redis.module';

@Injectable()
export class RemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RemindersService.name);
  private schedulerQueue: Queue | null = null;
  private schedulerWorker: Worker | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
  ) {}

  async onModuleInit() {
    const connection = this.redis.getBullConnection();
    if (!connection) return;

    this.schedulerQueue = new Queue('scheduler-queue', { connection });
    this.schedulerWorker = new Worker(
      'scheduler-queue',
      (job) => this.handleScheduledJob(job),
      { connection },
    );

    // Register multi-server safe repeatable jobs
    await Promise.all([
      this.schedulerQueue.add(
        'check-deadlines-and-overdue',
        {},
        { repeat: { pattern: '*/5 * * * *' }, jobId: 'repeat-deadlines-5m' },
      ),
      this.schedulerQueue.add(
        'check-not-started',
        {},
        { repeat: { pattern: '*/15 * * * *' }, jobId: 'repeat-not-started-15m' },
      ),
      this.schedulerQueue.add(
        'daily-morning-summary',
        {},
        { repeat: { pattern: '0 8 * * *' }, jobId: 'repeat-daily-8am' },
      ),
      this.schedulerQueue.add(
        'weekly-performance-digest',
        {},
        { repeat: { pattern: '0 9 * * 1' }, jobId: 'repeat-weekly-mon' },
      ),
      this.schedulerQueue.add(
        'nightly-maintenance',
        {},
        { repeat: { pattern: '0 2 * * *' }, jobId: 'repeat-nightly-2am' },
      ),
    ]);
  }

  async onModuleDestroy() {
    await this.schedulerWorker?.close();
    await this.schedulerQueue?.close();
  }

  private async handleScheduledJob(job: Job) {
    switch (job.name) {
      case 'check-deadlines-and-overdue':
        await this.scanDeadlinesAndOverdue();
        break;
      case 'check-not-started':
        await this.scanNotStartedTasks();
        break;
      case 'daily-morning-summary':
        await this.sendDailySummaries();
        break;
      case 'weekly-performance-digest':
        await this.sendWeeklyDigests();
        break;
      case 'nightly-maintenance':
        await this.runNightlyMaintenance();
        break;
      default:
        this.logger.warn(`Unknown scheduled job: ${job.name}`);
    }
  }

  async scanDeadlinesAndOverdue(now = new Date()) {
    const activeStatuses = [
      TaskStatus.ASSIGNED,
      TaskStatus.NOT_STARTED,
      TaskStatus.STARTED,
      TaskStatus.IN_PROGRESS,
      TaskStatus.UNDER_REVIEW,
      TaskStatus.ON_HOLD,
    ];

    const tasks = await this.prisma.task.findMany({
      where: { deletedAt: null, status: { in: activeStatuses } },
      include: {
        creator: { select: { id: true, name: true } },
        assignee: { select: { id: true, role: true, parentId: true } },
        links: { where: { deletedAt: null }, take: 1 },
      },
    });

    const adminsByCompany = new Map<string, string[]>();
    const getAdmins = async (companyId: string) => {
      if (!adminsByCompany.has(companyId)) {
        const admins = await this.prisma.user.findMany({
          where: { companyId, role: Role.ADMIN, deletedAt: null, status: 'ACTIVE' },
          select: { id: true },
        });
        adminsByCompany.set(companyId, admins.map((a) => a.id));
      }
      return adminsByCompany.get(companyId)!;
    };

    for (const task of tasks) {
      const diffMs = task.deadline.getTime() - now.getTime();
      const diffHours = diffMs / (1000 * 60 * 60);
      const adminIds = await getAdmins(task.companyId);
      const driveUrl = task.links[0]?.driveUrl ?? 'https://drive.google.com';
      const deadlineStr = task.deadline.toISOString().slice(0, 16).replace('T', ' ');

      if (diffMs < 0) {
        // Overdue alert (once per day)
        const todayKey = now.toISOString().slice(0, 10);
        const alreadySentToday = await this.prisma.reminder.findFirst({
          where: {
            taskId: task.id,
            type: ReminderType.OVERDUE,
            sentAt: { gte: new Date(`${todayKey}T00:00:00.000Z`) },
          },
        });
        if (!alreadySentToday) {
          const recipients = resolveNotificationRecipients({
            eventType: 'TASK_OVERDUE',
            assigneeId: task.assignee.id,
            assigneeRole: task.assignee.role,
            assigneeParentId: task.assignee.parentId,
            creatorId: task.createdBy,
            adminIds,
          });
          await this.notifications.dispatchToUsers({
            userIds: recipients,
            taskId: task.id,
            type: 'TASK_OVERDUE',
            title: `Overdue: ${task.title}`,
            body: `Task "${task.title}" passed deadline (${deadlineStr}).`,
            taskTitle: task.title,
            assignedBy: task.creator.name,
            deadline: deadlineStr,
            status: task.status,
            driveUrl,
            whatsappTemplate: 'task_overdue',
            idempotencySuffix: `overdue-${todayKey}`,
          });
          await this.prisma.reminder.create({
            data: {
              taskId: task.id,
              userId: task.assignee.id,
              type: ReminderType.OVERDUE,
              scheduledAt: now,
              sentAt: now,
            },
          });
        }

        // Escalate to Admin if overdue > 2 days
        const overdueDays = Math.abs(diffHours) / 24;
        if (overdueDays > 2) {
          const escalated = await this.prisma.reminder.findFirst({
            where: { taskId: task.id, type: ReminderType.ESCALATION },
          });
          if (!escalated) {
            await this.notifications.dispatchToUsers({
              userIds: adminIds,
              taskId: task.id,
              type: 'ESCALATION',
              title: `Escalation (>2 days overdue): ${task.title}`,
              body: `Task "${task.title}" is overdue by ${Math.floor(overdueDays)} days.`,
              taskTitle: task.title,
              assignedBy: task.creator.name,
              deadline: deadlineStr,
              status: task.status,
              driveUrl,
              whatsappTemplate: 'task_overdue',
              idempotencySuffix: 'escalation',
            });
            await this.prisma.reminder.create({
              data: {
                taskId: task.id,
                userId: adminIds[0] ?? task.createdBy,
                type: ReminderType.ESCALATION,
                scheduledAt: now,
                sentAt: now,
              },
            });
          }
        }
      } else if (diffHours <= 3) {
        const sent3h = await this.prisma.reminder.findFirst({
          where: { taskId: task.id, type: ReminderType.UPCOMING_3H },
        });
        if (!sent3h) {
          const recipients = resolveNotificationRecipients({
            eventType: 'REMINDER_3H',
            assigneeId: task.assignee.id,
            assigneeRole: task.assignee.role,
            assigneeParentId: task.assignee.parentId,
            creatorId: task.createdBy,
            adminIds,
          });
          await this.notifications.dispatchToUsers({
            userIds: recipients,
            taskId: task.id,
            type: 'REMINDER_3H',
            title: `3h Deadline Reminder: ${task.title}`,
            body: `Deadline in under 3 hours (${deadlineStr}).`,
            taskTitle: task.title,
            assignedBy: task.creator.name,
            deadline: deadlineStr,
            status: task.status,
            driveUrl,
            whatsappTemplate: 'task_reminder',
            idempotencySuffix: '3h',
          });
          await this.prisma.reminder.create({
            data: {
              taskId: task.id,
              userId: task.assignee.id,
              type: ReminderType.UPCOMING_3H,
              scheduledAt: now,
              sentAt: now,
            },
          });
        }
      } else if (diffHours <= 24) {
        const sent24h = await this.prisma.reminder.findFirst({
          where: { taskId: task.id, type: ReminderType.UPCOMING_24H },
        });
        if (!sent24h) {
          const recipients = resolveNotificationRecipients({
            eventType: 'REMINDER_24H',
            assigneeId: task.assignee.id,
            assigneeRole: task.assignee.role,
            assigneeParentId: task.assignee.parentId,
            creatorId: task.createdBy,
            adminIds,
          });
          await this.notifications.dispatchToUsers({
            userIds: recipients,
            taskId: task.id,
            type: 'REMINDER_24H',
            title: `24h Deadline Reminder: ${task.title}`,
            body: `Deadline within 24 hours (${deadlineStr}).`,
            taskTitle: task.title,
            assignedBy: task.creator.name,
            deadline: deadlineStr,
            status: task.status,
            driveUrl,
            whatsappTemplate: 'task_reminder',
            idempotencySuffix: '24h',
          });
          await this.prisma.reminder.create({
            data: {
              taskId: task.id,
              userId: task.assignee.id,
              type: ReminderType.UPCOMING_24H,
              scheduledAt: now,
              sentAt: now,
            },
          });
        }
      }
    }
  }

  async scanNotStartedTasks(now = new Date()) {
    const tasks = await this.prisma.task.findMany({
      where: {
        deletedAt: null,
        status: { in: [TaskStatus.ASSIGNED, TaskStatus.NOT_STARTED] },
        startDate: { lt: now },
      },
      include: {
        creator: { select: { id: true, name: true } },
        assignee: { select: { id: true, role: true, parentId: true } },
        links: { where: { deletedAt: null }, take: 1 },
      },
    });

    for (const task of tasks) {
      const sent = await this.prisma.reminder.findFirst({
        where: { taskId: task.id, type: ReminderType.NOT_STARTED },
      });
      if (sent) continue;

      const admins = await this.prisma.user.findMany({
        where: { companyId: task.companyId, role: Role.ADMIN, deletedAt: null, status: 'ACTIVE' },
        select: { id: true },
      });

      const recipients = resolveNotificationRecipients({
        eventType: 'NOT_STARTED_ALERT',
        assigneeId: task.assignee.id,
        assigneeRole: task.assignee.role,
        assigneeParentId: task.assignee.parentId,
        creatorId: task.createdBy,
        adminIds: admins.map((a) => a.id),
      });

      const driveUrl = task.links[0]?.driveUrl ?? 'https://drive.google.com';
      const deadlineStr = task.deadline.toISOString().slice(0, 16).replace('T', ' ');

      await this.notifications.dispatchToUsers({
        userIds: recipients,
        taskId: task.id,
        type: 'NOT_STARTED_ALERT',
        title: `Task not started: ${task.title}`,
        body: `Start date has passed and task "${task.title}" is still NOT_STARTED.`,
        taskTitle: task.title,
        assignedBy: task.creator.name,
        deadline: deadlineStr,
        status: task.status,
        driveUrl,
        whatsappTemplate: 'task_reminder',
        idempotencySuffix: 'not-started',
      });

      await this.prisma.reminder.create({
        data: {
          taskId: task.id,
          userId: task.assignee.id,
          type: ReminderType.NOT_STARTED,
          scheduledAt: now,
          sentAt: now,
        },
      });
    }
  }

  async sendDailySummaries() {
    const companies = await this.prisma.company.findMany({ where: { deletedAt: null } });
    for (const company of companies) {
      const leaders = await this.prisma.user.findMany({
        where: {
          companyId: company.id,
          role: { in: [Role.ADMIN, Role.EMPLOYEE] },
          deletedAt: null,
          status: 'ACTIVE',
        },
        select: { id: true },
      });
      const openTasks = await this.prisma.task.count({
        where: {
          companyId: company.id,
          deletedAt: null,
          status: { notIn: [TaskStatus.COMPLETED, TaskStatus.CANCELLED] },
        },
      });
      const todayKey = new Date().toISOString().slice(0, 10);
      await this.notifications.dispatchToUsers({
        userIds: leaders.map((l) => l.id),
        taskId: null,
        type: 'DAILY_SUMMARY',
        title: `Morning Task Summary (${todayKey})`,
        body: `There are currently ${openTasks} active tasks across ${company.name}.`,
        taskTitle: 'Daily Summary',
        assignedBy: 'OMS Scheduler',
        deadline: todayKey,
        status: 'ACTIVE',
        driveUrl: 'https://drive.google.com',
        whatsappTemplate: 'task_reminder',
        idempotencySuffix: `daily-${todayKey}`,
      });
    }
  }

  async sendWeeklyDigests() {
    const companies = await this.prisma.company.findMany({ where: { deletedAt: null } });
    for (const company of companies) {
      const admins = await this.prisma.user.findMany({
        where: { companyId: company.id, role: Role.ADMIN, deletedAt: null, status: 'ACTIVE' },
        select: { id: true },
      });
      const completedThisWeek = await this.prisma.task.count({
        where: {
          companyId: company.id,
          status: TaskStatus.COMPLETED,
          completedAt: { gte: new Date(Date.now() - 7 * 86400000) },
        },
      });
      const weekKey = new Date().toISOString().slice(0, 10);
      await this.notifications.dispatchToUsers({
        userIds: admins.map((a) => a.id),
        taskId: null,
        type: 'WEEKLY_DIGEST',
        title: `Weekly Performance Digest`,
        body: `${completedThisWeek} tasks were completed in the last 7 days.`,
        taskTitle: 'Weekly Digest',
        assignedBy: 'OMS Scheduler',
        deadline: weekKey,
        status: 'COMPLETED',
        driveUrl: 'https://drive.google.com',
        whatsappTemplate: 'task_update',
        idempotencySuffix: `weekly-${weekKey}`,
      });
    }
  }

  async runNightlyMaintenance() {
    // 1. Clean expired refresh tokens
    await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });

    // 2. Retry failed notifications with < 5 retries
    const failed = await this.prisma.notification.findMany({
      where: {
        status: NotificationStatus.FAILED,
        retryCount: { lt: 5 },
        channel: { not: NotificationChannel.IN_APP },
      },
      take: 50,
    });
    for (const notif of failed) {
      await this.prisma.notification.update({
        where: { id: notif.id },
        data: { status: NotificationStatus.QUEUED },
      });
    }
  }
}

@Module({
  providers: [RemindersService],
  exports: [RemindersService],
})
export class RemindersModule {}
