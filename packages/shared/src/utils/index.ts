import {
  ALLOWED_GOOGLE_DRIVE_HOSTS,
  ALLOWED_STATUS_TRANSITIONS,
  TERMINAL_STATUSES,
} from '../constants/index.js';
import { TaskStatus } from '../types/index.js';

/**
 * Validates that a URL uses HTTPS (or HTTP in tests/edge cases, though HTTPS preferred)
 * and points strictly to drive.google.com or docs.google.com.
 */
export function isValidGoogleDriveUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return false;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return ALLOWED_GOOGLE_DRIVE_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

/**
 * Checks whether transitioning from `currentStatus` to `nextStatus` is permitted
 * according to the task lifecycle state machine.
 */
export function canTransitionStatus(
  currentStatus: TaskStatus,
  nextStatus: TaskStatus,
): boolean {
  if (currentStatus === nextStatus) {
    return false;
  }
  const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus] ?? [];
  return allowed.includes(nextStatus);
}

/**
 * Computes whether a task is overdue at `referenceDate`.
 * OVERDUE = deadline passed AND status not COMPLETED / CANCELLED.
 */
export function isTaskOverdue(
  deadline: Date | string,
  status: TaskStatus,
  referenceDate: Date = new Date(),
): boolean {
  if (TERMINAL_STATUSES.has(status)) {
    return false;
  }
  const deadlineDate = typeof deadline === 'string' ? new Date(deadline) : deadline;
  return deadlineDate.getTime() < referenceDate.getTime();
}

/**
 * Formats a date/time in the given IANA company timezone.
 */
export function formatDateInTimezone(
  dateInput: Date | string,
  timezone = 'UTC',
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  },
): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  try {
    return new Intl.DateTimeFormat('en-US', {
      ...options,
      timeZone: timezone,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/**
 * Returns [startOfMonth, endOfMonth] in UTC for a `YYYY-MM` string.
 */
export function getMonthBounds(monthStr: string): { start: Date; end: Date } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthStr);
  if (!match) {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
    return { start, end };
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIndex + 1, 0, 23, 59, 59, 999));
  return { start, end };
}

/**
 * Formats a Date as YYYY-MM-DD in UTC.
 */
export function toIsoDateKey(dateInput: Date | string): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return date.toISOString().slice(0, 10);
}

/**
 * Calculates completion percentage safely.
 */
export function calculateCompletionPercent(completed: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((completed / total) * 100);
}
