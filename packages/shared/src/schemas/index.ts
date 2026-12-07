import { z } from 'zod';
import {
  DevicePlatform,
  Role,
  TaskLinkType,
  TaskPriority,
  TaskStatus,
  UserStatus,
} from '../types/index.js';
import { isValidGoogleDriveUrl } from '../utils/index.js';

export const googleDriveUrlSchema = z
  .string()
  .trim()
  .url('Must be a valid URL')
  .refine(isValidGoogleDriveUrl, {
    message: 'Only Google Drive or Google Docs URLs (drive.google.com, docs.google.com) are allowed',
  });

export const e164PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{6,14}$/, 'Phone number must be in E.164 format (e.g., +14155552671)');

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  deviceInfo: z.string().max(255).optional(),
});

export const verifyOtpSchema = z.object({
  otpToken: z.string().min(1, 'OTP session token is required'),
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  deviceInfo: z.string().max(255).optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1).optional(),
  deviceInfo: z.string().max(255).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[0-9]/, 'Password must include a number'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[0-9]/, 'Password must include a number'),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Valid email is required'),
  phone: e164PhoneSchema.optional().or(z.literal('')),
  password: z.string().min(8, 'Temporary password must be at least 8 characters'),
  department: z.string().trim().max(100).optional(),
  designation: z.string().trim().max(100).optional(),
  whatsappOptIn: z.boolean().optional().default(false),
  emailOptIn: z.boolean().optional().default(true),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: e164PhoneSchema.nullable().optional(),
  department: z.string().trim().max(100).nullable().optional(),
  designation: z.string().trim().max(100).nullable().optional(),
  status: z.nativeEnum(UserStatus).optional(),
  whatsappOptIn: z.boolean().optional(),
  emailOptIn: z.boolean().optional(),
  twoFactorEnabled: z.boolean().optional(),
  avatarUrl: z.string().url().nullable().optional(),
});

export const updateNotificationPreferencesSchema = z.object({
  emailEnabled: z.boolean().optional(),
  whatsappEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  quietHoursStart: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be HH:mm (24h)')
    .nullable()
    .optional(),
  quietHoursEnd: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be HH:mm (24h)')
    .nullable()
    .optional(),
});

export const registerDeviceTokenSchema = z.object({
  token: z.string().min(10, 'Device token is required'),
  platform: z.nativeEnum(DevicePlatform),
});

export const taskLinkInputSchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(100),
  driveUrl: googleDriveUrlSchema,
  type: z.nativeEnum(TaskLinkType).default(TaskLinkType.DETAILS),
});

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
    description: z.string().trim().min(5, 'Description is required').max(5000),
    priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
    assignedTo: z.string().uuid('Valid assignee user ID is required'),
    startDate: z.string().datetime({ message: 'Valid ISO start date is required' }),
    deadline: z.string().datetime({ message: 'Valid ISO deadline is required' }),
    driveUrl: googleDriveUrlSchema,
    driveLabel: z.string().trim().min(1).max(100).default('Task Details'),
    additionalLinks: z.array(taskLinkInputSchema).optional().default([]),
    tags: z.array(z.string().trim().min(1).max(40)).max(15).optional().default([]),
    parentTaskId: z.string().uuid().optional(),
    recurrenceRule: z.string().max(120).optional(),
    checklist: z.array(z.string().trim().min(1).max(200)).optional().default([]),
  })
  .refine((data) => new Date(data.deadline).getTime() > new Date(data.startDate).getTime(), {
    message: 'Deadline must be after start date',
    path: ['deadline'],
  });

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().min(5).max(5000).optional(),
    priority: z.nativeEnum(TaskPriority).optional(),
    startDate: z.string().datetime().optional(),
    deadline: z.string().datetime().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
    recurrenceRule: z.string().max(120).nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.deadline) {
        return new Date(data.deadline).getTime() > new Date(data.startDate).getTime();
      }
      return true;
    },
    { message: 'Deadline must be after start date', path: ['deadline'] },
  );

export const updateTaskStatusSchema = z.object({
  status: z.nativeEnum(TaskStatus),
  comment: z.string().trim().max(2000).optional(),
  submissionDriveUrl: googleDriveUrlSchema.optional(),
  submissionLabel: z.string().trim().min(1).max(100).optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
});

export const updateTaskProgressSchema = z.object({
  progressPercent: z.number().int().min(0).max(100),
  comment: z.string().trim().max(2000).optional(),
});

export const reassignTaskSchema = z.object({
  assignedTo: z.string().uuid('Valid assignee user ID is required'),
  comment: z.string().trim().max(1000).optional(),
});

export const addTaskCommentSchema = z.object({
  message: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
});

export const reviewTaskSchema = z.object({
  comment: z.string().trim().max(2000).optional(),
});

export const rejectTaskSchema = z.object({
  comment: z.string().trim().min(3, 'Rejection reason comment is required').max(2000),
});

export const taskFilterQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  assignedTo: z.string().uuid().optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  overdue: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  startDateFrom: z.string().datetime().optional(),
  deadlineTo: z.string().datetime().optional(),
  sortBy: z.enum(['deadline', 'createdAt', 'priority', 'status', 'progressPercent']).default('deadline'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  role: z.nativeEnum(Role).optional(),
});
