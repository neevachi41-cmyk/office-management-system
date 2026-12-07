import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { Role, TaskPriority, TaskStatus } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { resolveNotificationRecipients } from '../src/notifications/notifications.service';
import { TasksService } from '../src/tasks/tasks.service';

describe('Notification Rules (Section 4)', () => {
  const adminIds = ['admin-1'];

  it('notifies Admin instantly when Employee updates or completes a task', () => {
    const recipients = resolveNotificationRecipients({
      eventType: 'TASK_UPDATED',
      assigneeId: 'emp-1',
      assigneeRole: Role.EMPLOYEE,
      assigneeParentId: 'admin-1',
      creatorId: 'admin-1',
      adminIds,
    });
    expect(recipients).toEqual(['admin-1']);
  });

  it('notifies ONLY the intern Employee when Intern updates or completes a task (NEVER Admin)', () => {
    const updatedRecipients = resolveNotificationRecipients({
      eventType: 'TASK_UPDATED',
      assigneeId: 'intern-1',
      assigneeRole: Role.INTERN,
      assigneeParentId: 'emp-1',
      creatorId: 'emp-1',
      adminIds,
    });
    expect(updatedRecipients).toEqual(['emp-1']);
    expect(updatedRecipients).not.toContain('admin-1');

    const completedRecipients = resolveNotificationRecipients({
      eventType: 'TASK_COMPLETED',
      assigneeId: 'intern-1',
      assigneeRole: Role.INTERN,
      assigneeParentId: 'emp-1',
      creatorId: 'emp-1',
      adminIds,
    });
    expect(completedRecipients).toEqual(['emp-1']);
    expect(completedRecipients).not.toContain('admin-1');
  });

  it('notifies Intern and Employee (NOT Admin) for Intern deadline reminders and overdue alerts', () => {
    const reminderRecipients = resolveNotificationRecipients({
      eventType: 'REMINDER_24H',
      assigneeId: 'intern-1',
      assigneeRole: Role.INTERN,
      assigneeParentId: 'emp-1',
      creatorId: 'emp-1',
      adminIds,
    });
    expect(reminderRecipients).toEqual(['intern-1', 'emp-1']);
    expect(reminderRecipients).not.toContain('admin-1');
  });

  it('notifies Employee and Admin for Employee deadline reminders and overdue alerts', () => {
    const recipients = resolveNotificationRecipients({
      eventType: 'TASK_OVERDUE',
      assigneeId: 'emp-1',
      assigneeRole: Role.EMPLOYEE,
      assigneeParentId: 'admin-1',
      creatorId: 'admin-1',
      adminIds,
    });
    expect(recipients).toEqual(['emp-1', 'admin-1']);
  });
});

describe('TasksService RBAC, Hierarchy & Lifecycle Rules', () => {
  const createMockService = () => {
    const prisma = {
      user: { findFirst: vi.fn() },
      task: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
      taskUpdate: { create: vi.fn() },
      taskLink: { create: vi.fn() },
    } as any;
    const audit = { log: vi.fn() } as any;
    const redis = { delByPrefix: vi.fn() } as any;
    const events = { emit: vi.fn() } as any;
    return {
      service: new TasksService(prisma, audit, redis, events),
      prisma,
      audit,
      events,
    };
  };

  it('blocks Intern from creating/assigning tasks', async () => {
    const { service } = createMockService();
    const futureStart = new Date(Date.now() + 86400000).toISOString();
    const futureEnd = new Date(Date.now() + 2 * 86400000).toISOString();

    await expect(
      service.createTask(
        {
          id: 'intern-1',
          companyId: 'comp-1',
          role: Role.INTERN,
          parentId: 'emp-1',
          email: 'intern@oms.company',
          name: 'Intern',
        },
        {
          title: 'Test Task',
          description: 'Task description here',
          priority: TaskPriority.MEDIUM,
          assignedTo: 'intern-2',
          startDate: futureStart,
          deadline: futureEnd,
          driveUrl: 'https://drive.google.com/file/d/123/view',
        },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks Employee from assigning a task to another Employee or another Employee intern', async () => {
    const { service, prisma } = createMockService();
    prisma.user.findFirst.mockResolvedValue({
      id: 'intern-other',
      companyId: 'comp-1',
      role: Role.INTERN,
      parentId: 'emp-2',
      status: 'ACTIVE',
    });

    const futureStart = new Date(Date.now() + 86400000).toISOString();
    const futureEnd = new Date(Date.now() + 2 * 86400000).toISOString();

    await expect(
      service.createTask(
        {
          id: 'emp-1',
          companyId: 'comp-1',
          role: Role.EMPLOYEE,
          parentId: 'admin-1',
          email: 'emp1@oms.company',
          name: 'Emp 1',
        },
        {
          title: 'Cross-team task',
          description: 'Attempt to assign outside hierarchy',
          priority: TaskPriority.HIGH,
          assignedTo: 'intern-other',
          startDate: futureStart,
          deadline: futureEnd,
          driveUrl: 'https://docs.google.com/document/d/abc/edit',
        },
      ),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('rejects non-Google Drive URLs with 422', async () => {
    const { service } = createMockService();
    const futureStart = new Date(Date.now() + 86400000).toISOString();
    const futureEnd = new Date(Date.now() + 2 * 86400000).toISOString();

    await expect(
      service.createTask(
        {
          id: 'admin-1',
          companyId: 'comp-1',
          role: Role.ADMIN,
          parentId: null,
          email: 'admin@oms.company',
          name: 'Admin',
        },
        {
          title: 'Invalid link task',
          description: 'Trying Dropbox URL',
          priority: TaskPriority.MEDIUM,
          assignedTo: 'emp-1',
          startDate: futureStart,
          deadline: futureEnd,
          driveUrl: 'https://dropbox.com/s/123/doc.pdf',
        },
      ),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('returns 422 on invalid status transition (e.g. NOT_STARTED -> UNDER_REVIEW)', async () => {
    const { service, prisma } = createMockService();
    prisma.task.findFirst.mockResolvedValue({
      id: 'task-1',
      companyId: 'comp-1',
      status: TaskStatus.NOT_STARTED,
      progressPercent: 0,
      createdBy: 'emp-1',
      assignedTo: 'intern-1',
      assignee: { id: 'intern-1', role: Role.INTERN, parentId: 'emp-1' },
    });

    await expect(
      service.updateStatus(
        {
          id: 'intern-1',
          companyId: 'comp-1',
          role: Role.INTERN,
          parentId: 'emp-1',
          email: 'intern@oms.company',
          name: 'Intern',
        },
        'task-1',
        { status: TaskStatus.UNDER_REVIEW },
      ),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('prevents assignee from setting assigner-only status ON_HOLD', async () => {
    const { service, prisma } = createMockService();
    prisma.task.findFirst.mockResolvedValue({
      id: 'task-1',
      companyId: 'comp-1',
      status: TaskStatus.IN_PROGRESS,
      progressPercent: 50,
      createdBy: 'emp-1',
      assignedTo: 'intern-1',
      assignee: { id: 'intern-1', role: Role.INTERN, parentId: 'emp-1' },
    });

    await expect(
      service.updateStatus(
        {
          id: 'intern-1',
          companyId: 'comp-1',
          role: Role.INTERN,
          parentId: 'emp-1',
          email: 'intern@oms.company',
          name: 'Intern',
        },
        'task-1',
        { status: TaskStatus.ON_HOLD },
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
