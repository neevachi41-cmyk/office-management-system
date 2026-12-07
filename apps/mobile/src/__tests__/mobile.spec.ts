import { describe, expect, it } from 'vitest';
import { TaskStatus, canTransitionStatus, isValidGoogleDriveUrl } from '@oms/shared';

describe('@oms/mobile shared integration', () => {
  it('uses shared status transition and Drive link validation rules', () => {
    expect(canTransitionStatus(TaskStatus.NOT_STARTED, TaskStatus.STARTED)).toBe(true);
    expect(canTransitionStatus(TaskStatus.NOT_STARTED, TaskStatus.COMPLETED)).toBe(false);
    expect(isValidGoogleDriveUrl('https://drive.google.com/file/d/mobile-test/view')).toBe(true);
  });
});
