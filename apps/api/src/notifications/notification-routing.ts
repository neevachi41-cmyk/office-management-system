import { Role } from '@prisma/client';

export type RoutingEventKind =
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

export interface NotificationRoutingContext {
  event: RoutingEventKind;
  actorId?: string;
  assigneeId: string;
  assigneeRole: Role;
  assigneeParentId: string | null;
  adminIds: string[];
}

/**
 * Pure Section 4 notification routing rules:
 * - Intern work updates & reminders NEVER notify Admin (dashboard view only).
 * - Employee work updates notify Admin (instant).
 * - Reminders/overdue/not-started on Employee tasks notify Employee + Admin.
 * - Reminders/overdue/not-started on Intern tasks notify Intern + their parent Employee.
 */
export function resolveNotificationRecipients(ctx: NotificationRoutingContext): string[] {
  const recipients = new Set<string>();

  switch (ctx.event) {
    case 'TASK_ASSIGNED': {
      recipients.add(ctx.assigneeId);
      break;
    }

    case 'TASK_UPDATED':
    case 'TASK_STARTED':
    case 'TASK_COMPLETED':
    case 'TASK_COMMENTED': {
      if (ctx.assigneeRole === Role.EMPLOYEE) {
        // Employee updated a task -> notify Admin (instant)
        for (const adminId of ctx.adminIds) {
          if (adminId !== ctx.actorId) {
            recipients.add(adminId);
          }
        }
        // If Admin commented/updated, also notify the Employee
        if (ctx.actorId && ctx.actorId !== ctx.assigneeId) {
          recipients.add(ctx.assigneeId);
        }
      } else if (ctx.assigneeRole === Role.INTERN) {
        // CRITICAL Section 4 rule: Intern updates go ONLY to the Employee (and Intern if Employee acted), NEVER to Admin
        if (ctx.assigneeParentId && ctx.assigneeParentId !== ctx.actorId) {
          recipients.add(ctx.assigneeParentId);
        }
        if (ctx.actorId && ctx.actorId !== ctx.assigneeId) {
          recipients.add(ctx.assigneeId);
        }
      }
      break;
    }

    case 'TASK_APPROVED':
    case 'TASK_REJECTED': {
      // Notify assignee (Employee or Intern). Never notify Admin if Intern task.
      recipients.add(ctx.assigneeId);
      break;
    }

    case 'REMINDER_24H':
    case 'REMINDER_3H':
    case 'TASK_OVERDUE':
    case 'NOT_STARTED_ALERT': {
      recipients.add(ctx.assigneeId);
      if (ctx.assigneeRole === Role.EMPLOYEE) {
        for (const adminId of ctx.adminIds) {
          recipients.add(adminId);
        }
      } else if (ctx.assigneeRole === Role.INTERN && ctx.assigneeParentId) {
        recipients.add(ctx.assigneeParentId);
      }
      break;
    }
  }

  return Array.from(recipients);
}

/**
 * Checks whether the current HH:mm falls inside user's quiet hours window.
 */
export function isWithinQuietHours(
  now: Date,
  quietStart?: string | null,
  quietEnd?: string | null,
): boolean {
  if (!quietStart || !quietEnd) return false;
  const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const current = now.getUTCHours() * 60 + now.getUTCMinutes();
  const start = toMinutes(quietStart);
  const end = toMinutes(quietEnd);
  if (start <= end) {
    return current >= start && current < end;
  }
  // Overnight quiet hours e.g. 22:00 -> 07:00
  return current >= start || current < end;
}
