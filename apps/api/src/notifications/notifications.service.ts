import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  NotificationChannel,
  NotificationStatus,
  Role,
} from '@prisma/client';
import { Job, Queue, Worker } from 'bullmq';
import { Subscription } from 'rxjs';
import { DomainEventsService, TaskDomainEvent } from '../common/events/domain-events';
import { PrismaService } from '../prisma/prisma.module';
import { RedisService } from '../redis/redis.module';
import { EmailService } from './email.service';
import { PushService } from './push.service';
import { WhatsappService, WhatsAppTemplateName } from './whatsapp.service';

export interface NotificationJobData {
  notificationId: string;
  userId: string;
  channel: NotificationChannel;
  taskTitle: string;
  assignedBy: string;
  deadline: string;
  status: string;
  driveUrl: string;
  taskId: string | null;
  subject: string;
  messageBody: string;
  whatsappTemplate: WhatsAppTemplateName;
}

/**
 * Pure recipient resolver implementing Section 4 Notification Rules:
 * - Employee tasks: Employee gets notified on assign/update/reminders; Admin gets instant updates on Employee work & Employee reminders.
 * - Intern tasks: Intern gets notified on assign & own reminders; Intern's Employee gets notified on Intern updates & Intern reminders;
 *   Admin NEVER receives intern-work notifications (dashboard view only).
 */
export function resolveNotificationRecipients(params: {
  eventType:
    | 'TASK_ASSIGNED'
    | 'TASK_UPDATED'
    | 'TASK_STARTED'
    | 'TASK_COMPLETED'
    | 'TASK_APPROVED'
    | 'TASK_REJECTED'
    | 'TASK_COMMENTED'
    | 'REMINDER_24H'
    | 'REMINDER_3H'
    | 'TASK_OVERDUE'
    | 'NOT_STARTED_ALERT';
  assigneeId: string;
  assigneeRole: Role;
  assigneeParentId: string | null;
  creatorId: string;
  adminIds: string[];
}): string[] {
  const recipients = new Set<string>();
  const { eventType, assigneeId, assigneeRole, assigneeParentId, creatorId, adminIds } = params;

  if (assigneeRole === Role.EMPLOYEE) {
    if (eventType === 'TASK_ASSIGNED') {
      recipients.add(assigneeId);
      adminIds.forEach((id) => recipients.add(id));
    } else if (
      eventType === 'TASK_UPDATED' ||
      eventType === 'TASK_STARTED' ||
      eventType === 'TASK_COMPLETED' ||
      eventType === 'TASK_COMMENTED'
    ) {
      adminIds.forEach((id) => recipients.add(id));
    } else if (eventType === 'TASK_APPROVED' || eventType === 'TASK_REJECTED') {
      recipients.add(assigneeId);
    } else {
      recipients.add(assigneeId);
      adminIds.forEach((id) => recipients.add(id));
    }
  } else if (assigneeRole === Role.INTERN) {
    // CRITICAL RULE (Section 4): Admin NEVER receives intern-work notifications
    if (eventType === 'TASK_ASSIGNED') {
      recipients.add(assigneeId);
    } else if (
      eventType === 'TASK_UPDATED' ||
      eventType === 'TASK_STARTED' ||
      eventType === 'TASK_COMPLETED' ||
      eventType === 'TASK_COMMENTED'
    ) {
      if (assigneeParentId) recipients.add(assigneeParentId);
      else recipients.add(creatorId);
    } else if (eventType === 'TASK_APPROVED' || eventType === 'TASK_REJECTED') {
      recipients.add(assigneeId);
    } else {
      recipients.add(assigneeId);
      if (assigneeParentId) recipients.add(assigneeParentId);
    }
  }

  return Array.from(recipients);
}

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private subscription: Subscription | null = null;
  private emailQueue: Queue | null = null;
  private whatsappQueue: Queue | null = null;
  private pushQueue: Queue | null = null;
  private workers: Worker[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
    private readonly events: DomainEventsService,
    private readonly emailService: EmailService,
    private readonly whatsappService: WhatsappService,
    private readonly pushService: PushService,
  ) {}

  onModuleInit() {
    this.subscription = this.events.events$.subscribe((ev) => {
      void this.handleDomainEvent(ev).catch((err) =>
        this.logger.error(`Failed handling domain event ${ev.type}: ${(err as Error).message}`),
      );
    });

    const connection = this.redis.getBullConnection();
    if (connection) {
      const defaultJobOpts = {
        attempts: 4,
        backoff: { type: 'exponential' as const, delay: 2000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      };
      this.emailQueue = new Queue('email-queue', { connection, defaultJobOptions: defaultJobOpts });
      this.whatsappQueue = new Queue('whatsapp-queue', { connection, defaultJobOptions: defaultJobOpts });
      this.pushQueue = new Queue('push-queue', { connection, defaultJobOptions: defaultJobOpts });

      this.workers.push(
        new Worker('email-queue', (job) => this.processJob(job), { connection }),
        new Worker('whatsapp-queue', (job) => this.processJob(job), { connection }),
        new Worker('push-queue', (job) => this.processJob(job), { connection }),
      );
    }
  }

  async onModuleDestroy() {
    this.subscription?.unsubscribe();
    await Promise.all(this.workers.map((w) => w.close()));
    await Promise.all([
      this.emailQueue?.close(),
      this.whatsappQueue?.close(),
      this.pushQueue?.close(),
    ]);
  }

  private isWithinQuietHours(start?: string | null, end?: string | null): boolean {
    if (!start || !end) return false;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (start <= end) {
      return hhmm >= start && hhmm <= end;
    }
    return hhmm >= start || hhmm <= end;
  }

  private async handleDomainEvent(event: TaskDomainEvent) {
    const task = await this.prisma.task.findFirst({
      where: { id: event.taskId, deletedAt: null },
      include: {
        creator: { select: { id: true, name: true } },
        assignee: { select: { id: true, name: true, role: true, parentId: true } },
        links: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!task) return;

    const admins = await this.prisma.user.findMany({
      where: { companyId: event.companyId, role: Role.ADMIN, deletedAt: null, status: 'ACTIVE' },
      select: { id: true },
    });

    const eventTypeMap: Record<
      TaskDomainEvent['type'],
      Parameters<typeof resolveNotificationRecipients>[0]['eventType']
    > = {
      TaskAssigned: 'TASK_ASSIGNED',
      TaskUpdated: 'TASK_UPDATED',
      TaskStarted: 'TASK_STARTED',
      TaskCompleted: 'TASK_COMPLETED',
      TaskApproved: 'TASK_APPROVED',
      TaskRejected: 'TASK_REJECTED',
      TaskCommented: 'TASK_COMMENTED',
    };

    const mappedType = eventTypeMap[event.type];
    const recipientIds = resolveNotificationRecipients({
      eventType: mappedType,
      assigneeId: task.assignee.id,
      assigneeRole: task.assignee.role,
      assigneeParentId: task.assignee.parentId,
      creatorId: task.createdBy,
      adminIds: admins.map((a) => a.id),
    });

    const filteredRecipients = recipientIds.filter(
      (id) => id !== event.actorId || mappedType === 'TASK_ASSIGNED',
    );

    const driveUrl = task.links[0]?.driveUrl ?? 'https://drive.google.com';
    const deadlineStr = task.deadline.toISOString().slice(0, 16).replace('T', ' ');
    const title = this.buildEventTitle(mappedType, task.title);
    const body = `${title} | Assigned by: ${task.creator.name} | Status: ${task.status} | Deadline: ${deadlineStr} | Drive: ${driveUrl}`;
    const whatsappTemplate: WhatsAppTemplateName =
      mappedType === 'TASK_ASSIGNED' ? 'task_assigned' : 'task_update';

    await this.dispatchToUsers({
      userIds: filteredRecipients,
      taskId: task.id,
      type: mappedType,
      title,
      body,
      taskTitle: task.title,
      assignedBy: task.creator.name,
      deadline: deadlineStr,
      status: task.status,
      driveUrl,
      whatsappTemplate,
      idempotencySuffix: `${event.type}-${Date.now()}`,
    });
  }

  private buildEventTitle(type: string, taskTitle: string): string {
    switch (type) {
      case 'TASK_ASSIGNED':
        return `New task assigned: ${taskTitle}`;
      case 'TASK_STARTED':
        return `Task started: ${taskTitle}`;
      case 'TASK_COMPLETED':
        return `Task completed: ${taskTitle}`;
      case 'TASK_APPROVED':
        return `Task approved: ${taskTitle}`;
      case 'TASK_REJECTED':
        return `Task returned for revision: ${taskTitle}`;
      case 'TASK_COMMENTED':
        return `New comment on: ${taskTitle}`;
      case 'REMINDER_24H':
        return `Deadline in 24h: ${taskTitle}`;
      case 'REMINDER_3H':
        return `Deadline in 3h: ${taskTitle}`;
      case 'TASK_OVERDUE':
        return `Task overdue: ${taskTitle}`;
      case 'NOT_STARTED_ALERT':
        return `Task not started by start date: ${taskTitle}`;
      default:
        return `Task updated: ${taskTitle}`;
    }
  }

  async dispatchToUsers(params: {
    userIds: string[];
    taskId: string | null;
    type: string;
    title: string;
    body: string;
    taskTitle: string;
    assignedBy: string;
    deadline: string;
    status: string;
    driveUrl: string;
    whatsappTemplate: WhatsAppTemplateName;
    idempotencySuffix: string;
  }) {
    if (params.userIds.length === 0) return;

    const users = await this.prisma.user.findMany({
      where: { id: { in: params.userIds }, deletedAt: null, status: 'ACTIVE' },
      include: { notificationPreference: true },
    });

    for (const user of users) {
      const pref = user.notificationPreference;
      const quiet = this.isWithinQuietHours(pref?.quietHoursStart, pref?.quietHoursEnd);

      const inAppKey = `${params.type}:${params.taskId ?? 'none'}:${user.id}:IN_APP:${params.idempotencySuffix}`;
      await this.createNotificationRecord({
        userId: user.id,
        taskId: params.taskId,
        type: params.type,
        title: params.title,
        body: params.body,
        channel: NotificationChannel.IN_APP,
        status: NotificationStatus.DELIVERED,
        idempotencyKey: inAppKey,
        sentAt: new Date(),
      });

      if (quiet) continue;

      const channelsToDispatch: NotificationChannel[] = [];
      if (user.emailOptIn && (pref?.emailEnabled ?? true)) {
        channelsToDispatch.push(NotificationChannel.EMAIL);
      }
      if (user.whatsappOptIn && user.phone && (pref?.whatsappEnabled ?? true)) {
        channelsToDispatch.push(NotificationChannel.WHATSAPP);
      }
      if (pref?.pushEnabled ?? true) {
        channelsToDispatch.push(NotificationChannel.PUSH);
      }

      for (const channel of channelsToDispatch) {
        const key = `${params.type}:${params.taskId ?? 'none'}:${user.id}:${channel}:${params.idempotencySuffix}`;
        const record = await this.createNotificationRecord({
          userId: user.id,
          taskId: params.taskId,
          type: params.type,
          title: params.title,
          body: params.body,
          channel,
          status: NotificationStatus.QUEUED,
          idempotencyKey: key,
        });
        if (!record) continue;

        const jobPayload: NotificationJobData = {
          notificationId: record.id,
          userId: user.id,
          channel,
          taskTitle: params.taskTitle,
          assignedBy: params.assignedBy,
          deadline: params.deadline,
          status: params.status,
          driveUrl: params.driveUrl,
          taskId: params.taskId,
          subject: params.title,
          messageBody: params.body,
          whatsappTemplate: params.whatsappTemplate,
        };

        await this.enqueueOrExecute(jobPayload);
      }
    }
  }

  private async createNotificationRecord(data: {
    userId: string;
    taskId: string | null;
    type: string;
    title: string;
    body: string;
    channel: NotificationChannel;
    status: NotificationStatus;
    idempotencyKey: string;
    sentAt?: Date;
  }) {
    const existing = await this.prisma.notification.findUnique({
      where: { idempotencyKey: data.idempotencyKey },
    });
    if (existing) return null;

    return this.prisma.notification.create({ data });
  }

  private async enqueueOrExecute(payload: NotificationJobData) {
    const queue =
      payload.channel === NotificationChannel.EMAIL
        ? this.emailQueue
        : payload.channel === NotificationChannel.WHATSAPP
          ? this.whatsappQueue
          : this.pushQueue;

    if (queue) {
      await queue.add(payload.channel.toLowerCase(), payload, {
        jobId: payload.notificationId,
      });
    } else {
      await this.executeDelivery(payload);
    }
  }

  private async processJob(job: Job<NotificationJobData>) {
    await this.executeDelivery(job.data);
  }

  async executeDelivery(payload: NotificationJobData) {
    try {
      const user = await this.prisma.user.findUnique({ where: { id: payload.userId } });
      if (!user) return;

      const webUrl = this.config.get<string>('WEB_APP_URL') ?? 'http://localhost:5173';
      const appUrl = payload.taskId ? `${webUrl}/tasks/${payload.taskId}` : webUrl;

      if (payload.channel === NotificationChannel.EMAIL) {
        await this.emailService.sendEmail({
          to: user.email,
          subject: payload.subject,
          taskTitle: payload.taskTitle,
          assignedBy: payload.assignedBy,
          deadline: payload.deadline,
          status: payload.status,
          driveUrl: payload.driveUrl,
          appUrl,
          messageBody: payload.messageBody,
        });
      } else if (payload.channel === NotificationChannel.WHATSAPP && user.phone) {
        await this.whatsappService.sendTemplateMessage({
          toPhone: user.phone,
          template: payload.whatsappTemplate,
          taskTitle: payload.taskTitle,
          assignedBy: payload.assignedBy,
          deadline: payload.deadline,
          status: payload.status,
          driveUrl: payload.driveUrl,
        });
      } else if (payload.channel === NotificationChannel.PUSH) {
        await this.pushService.sendPushToUser({
          userId: user.id,
          title: payload.subject,
          body: payload.messageBody,
          taskId: payload.taskId,
          driveUrl: payload.driveUrl,
        });
      }

      await this.prisma.notification.update({
        where: { id: payload.notificationId },
        data: { status: NotificationStatus.SENT, sentAt: new Date(), errorMessage: null },
      });
    } catch (error) {
      const errMsg = (error as Error).message;
      await this.prisma.notification.update({
        where: { id: payload.notificationId },
        data: {
          status: NotificationStatus.FAILED,
          retryCount: { increment: 1 },
          errorMessage: errMsg,
        },
      });
      throw error;
    }
  }

  async listUserNotifications(userId: string, page = 1, limit = 30, unreadOnly = false) {
    const where: Record<string, unknown> = {
      userId,
      channel: NotificationChannel.IN_APP,
      deletedAt: null,
      ...(unreadOnly ? { readAt: null } : {}),
    };
    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);

    return {
      data: items,
      message: 'Notifications retrieved',
      meta: { page, limit, total, totalPages: Math.ceil(total / limit), unreadCount },
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    return this.prisma.notification.updateMany({
      where: { id: notificationId, userId, deletedAt: null },
      data: { readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string) {
    const res = await this.prisma.notification.updateMany({
      where: { userId, readAt: null, deletedAt: null },
      data: { readAt: new Date() },
    });
    return { updatedCount: res.count };
  }

  async handleWhatsappWebhookReceipt(payload: Record<string, unknown>) {
    this.logger.log(`Received WhatsApp webhook receipt: ${JSON.stringify(payload)}`);
    return { received: true };
  }
}
