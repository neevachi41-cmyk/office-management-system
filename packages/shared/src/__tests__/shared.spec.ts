import { describe, expect, it } from 'vitest';
import {
  TaskPriority,
  TaskStatus,
  canTransitionStatus,
  createTaskSchema,
  getMonthBounds,
  isTaskOverdue,
  isValidGoogleDriveUrl,
} from '../index';

describe('@oms/shared utilities and schemas', () => {
  it('validates Google Drive and Docs URLs strictly', () => {
    expect(isValidGoogleDriveUrl('https://drive.google.com/file/d/12345/view')).toBe(true);
    expect(isValidGoogleDriveUrl('https://docs.google.com/document/d/abc/edit')).toBe(true);
    expect(isValidGoogleDriveUrl('https://dropbox.com/s/123/file')).toBe(false);
    expect(isValidGoogleDriveUrl('https://evil.drive.google.com.attacker.io/file')).toBe(false);
    expect(isValidGoogleDriveUrl('not-a-url')).toBe(false);
  });

  it('enforces allowed task lifecycle state transitions', () => {
    expect(canTransitionStatus(TaskStatus.ASSIGNED, TaskStatus.NOT_STARTED)).toBe(true);
    expect(canTransitionStatus(TaskStatus.NOT_STARTED, TaskStatus.STARTED)).toBe(true);
    expect(canTransitionStatus(TaskStatus.STARTED, TaskStatus.IN_PROGRESS)).toBe(true);
    expect(canTransitionStatus(TaskStatus.IN_PROGRESS, TaskStatus.UNDER_REVIEW)).toBe(true);
    expect(canTransitionStatus(TaskStatus.UNDER_REVIEW, TaskStatus.COMPLETED)).toBe(true);
    expect(canTransitionStatus(TaskStatus.UNDER_REVIEW, TaskStatus.IN_PROGRESS)).toBe(true);

    // Invalid jumps
    expect(canTransitionStatus(TaskStatus.NOT_STARTED, TaskStatus.COMPLETED)).toBe(false);
    expect(canTransitionStatus(TaskStatus.CANCELLED, TaskStatus.IN_PROGRESS)).toBe(false);
    expect(canTransitionStatus(TaskStatus.IN_PROGRESS, TaskStatus.IN_PROGRESS)).toBe(false);
  });

  it('computes overdue status properly', () => {
    const past = new Date(Date.now() - 3600 * 1000);
    const future = new Date(Date.now() + 3600 * 1000);

    expect(isTaskOverdue(past, TaskStatus.IN_PROGRESS)).toBe(true);
    expect(isTaskOverdue(past, TaskStatus.COMPLETED)).toBe(false);
    expect(isTaskOverdue(past, TaskStatus.CANCELLED)).toBe(false);
    expect(isTaskOverdue(future, TaskStatus.IN_PROGRESS)).toBe(false);
  });

  it('rejects task creation when deadline <= startDate or non-Drive URL', () => {
    const start = '2027-01-10T09:00:00.000Z';
    const invalidDeadline = '2027-01-09T09:00:00.000Z';

    const result = createTaskSchema.safeParse({
      title: 'Prepare report',
      description: 'Detailed monthly task report',
      priority: TaskPriority.HIGH,
      assignedTo: '11111111-1111-4111-8111-111111111111',
      startDate: start,
      deadline: invalidDeadline,
      driveUrl: 'https://example.com/file.pdf',
    });

    expect(result.success).toBe(false);
  });

  it('computes month bounds accurately', () => {
    const { start, end } = getMonthBounds('2026-02');
    expect(start.toISOString()).toBe('2026-02-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-02-28T23:59:59.999Z');
  });
});
