import { Role, TaskPriority, TaskStatus } from '../types/index.js';

export const ALLOWED_GOOGLE_DRIVE_HOSTS = new Set([
  'drive.google.com',
  'docs.google.com',
]);

/**
 * Allowed state transitions for tasks per Section 5.
 * Note: CREATED -> ASSIGNED happens on creation; ASSIGNED -> NOT_STARTED is also normalized
 * or explicitly allowed so tasks start cleanly in ASSIGNED or NOT_STARTED.
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  [TaskStatus.CREATED]: [TaskStatus.ASSIGNED, TaskStatus.NOT_STARTED, TaskStatus.CANCELLED],
  [TaskStatus.ASSIGNED]: [
    TaskStatus.NOT_STARTED,
    TaskStatus.STARTED,
    TaskStatus.ON_HOLD,
    TaskStatus.CANCELLED,
  ],
  [TaskStatus.NOT_STARTED]: [
    TaskStatus.STARTED,
    TaskStatus.ON_HOLD,
    TaskStatus.CANCELLED,
  ],
  [TaskStatus.STARTED]: [
    TaskStatus.IN_PROGRESS,
    TaskStatus.ON_HOLD,
    TaskStatus.CANCELLED,
  ],
  [TaskStatus.IN_PROGRESS]: [
    TaskStatus.UNDER_REVIEW,
    TaskStatus.ON_HOLD,
    TaskStatus.CANCELLED,
  ],
  [TaskStatus.UNDER_REVIEW]: [
    TaskStatus.COMPLETED,
    TaskStatus.IN_PROGRESS,
    TaskStatus.ON_HOLD,
    TaskStatus.CANCELLED,
  ],
  [TaskStatus.COMPLETED]: [
    // Admin / assigner reopen support
    TaskStatus.IN_PROGRESS,
  ],
  [TaskStatus.ON_HOLD]: [
    TaskStatus.NOT_STARTED,
    TaskStatus.STARTED,
    TaskStatus.IN_PROGRESS,
    TaskStatus.CANCELLED,
  ],
  [TaskStatus.CANCELLED]: [],
};

export const ASSIGNER_ONLY_STATUSES = new Set<TaskStatus>([
  TaskStatus.ON_HOLD,
  TaskStatus.CANCELLED,
  TaskStatus.COMPLETED,
]);

export const TERMINAL_STATUSES = new Set<TaskStatus>([
  TaskStatus.COMPLETED,
  TaskStatus.CANCELLED,
]);

export const ROLE_HIERARCHY: Record<Role, number> = {
  [Role.ADMIN]: 3,
  [Role.EMPLOYEE]: 2,
  [Role.INTERN]: 1,
};

export const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  [TaskPriority.LOW]: 1,
  [TaskPriority.MEDIUM]: 2,
  [TaskPriority.HIGH]: 3,
  [TaskPriority.URGENT]: 4,
};

export const DRIVE_SHARING_REMINDER =
  'Reminder: Set Google Drive sharing to "Anyone with the link can view" or share it directly with the assignee email.';

export const NOTIFICATION_RULES = {
  /**
   * Section 4: Intern updates go ONLY to the intern's Employee, NEVER to Admin.
   */
  INTERN_WORK_NOTIFY_ADMIN: false,
  REMINDER_WINDOWS_HOURS: [24, 3] as const,
} as const;
