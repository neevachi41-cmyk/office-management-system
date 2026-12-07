export enum Role {
  ADMIN = 'ADMIN',
  EMPLOYEE = 'EMPLOYEE',
  INTERN = 'INTERN',
}

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum TaskStatus {
  CREATED = 'CREATED',
  ASSIGNED = 'ASSIGNED',
  NOT_STARTED = 'NOT_STARTED',
  STARTED = 'STARTED',
  IN_PROGRESS = 'IN_PROGRESS',
  UNDER_REVIEW = 'UNDER_REVIEW',
  COMPLETED = 'COMPLETED',
  ON_HOLD = 'ON_HOLD',
  CANCELLED = 'CANCELLED',
}

export enum TaskLinkType {
  DETAILS = 'DETAILS',
  SUBMISSION = 'SUBMISSION',
}

export enum TaskUpdateType {
  STATUS_CHANGE = 'STATUS_CHANGE',
  COMMENT = 'COMMENT',
  PROGRESS = 'PROGRESS',
  LINK_CHANGE = 'LINK_CHANGE',
}

export enum NotificationChannel {
  IN_APP = 'IN_APP',
  EMAIL = 'EMAIL',
  WHATSAPP = 'WHATSAPP',
  PUSH = 'PUSH',
}

export enum NotificationStatus {
  QUEUED = 'QUEUED',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
}

export enum NotificationEventType {
  TASK_ASSIGNED = 'TASK_ASSIGNED',
  TASK_UPDATED = 'TASK_UPDATED',
  TASK_STARTED = 'TASK_STARTED',
  TASK_COMPLETED = 'TASK_COMPLETED',
  TASK_APPROVED = 'TASK_APPROVED',
  TASK_REJECTED = 'TASK_REJECTED',
  TASK_OVERDUE = 'TASK_OVERDUE',
  REMINDER_24H = 'REMINDER_24H',
  REMINDER_3H = 'REMINDER_3H',
  NOT_STARTED_ALERT = 'NOT_STARTED_ALERT',
  DAILY_SUMMARY = 'DAILY_SUMMARY',
  WEEKLY_DIGEST = 'WEEKLY_DIGEST',
  ESCALATION = 'ESCALATION',
}

export enum DevicePlatform {
  ANDROID = 'ANDROID',
  IOS = 'IOS',
  WEB = 'WEB',
}

export enum ReminderType {
  UPCOMING_24H = 'UPCOMING_24H',
  UPCOMING_3H = 'UPCOMING_3H',
  NOT_STARTED = 'NOT_STARTED',
  OVERDUE = 'OVERDUE',
  ESCALATION = 'ESCALATION',
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages?: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message: string;
  meta?: PaginationMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface CompanyDto {
  id: string;
  name: string;
  logoUrl: string | null;
  timezone: string;
}

export interface UserSummaryDto {
  id: string;
  companyId: string;
  role: Role;
  parentId: string | null;
  name: string;
  email: string;
  phone: string | null;
  whatsappOptIn: boolean;
  emailOptIn: boolean;
  avatarUrl: string | null;
  department: string | null;
  designation: string | null;
  status: UserStatus;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface TaskLinkDto {
  id: string;
  taskId: string;
  label: string;
  driveUrl: string;
  type: TaskLinkType;
  addedBy: string;
  createdAt: string;
}

export interface TaskChecklistDto {
  id: string;
  taskId: string;
  text: string;
  isDone: boolean;
}

export interface TaskUpdateDto {
  id: string;
  taskId: string;
  userId: string;
  user?: Pick<UserSummaryDto, 'id' | 'name' | 'role' | 'avatarUrl'>;
  type: TaskUpdateType;
  oldValue: string | null;
  newValue: string | null;
  message: string | null;
  createdAt: string;
}

export interface AttachmentDto {
  id: string;
  taskId: string;
  uploadedBy: string;
  fileUrl: string;
  fileName: string;
  size: number;
  mimeType: string;
  createdAt: string;
}

export interface TaskDto {
  id: string;
  companyId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  isOverdue: boolean;
  progressPercent: number;
  createdBy: string;
  assignedTo: string;
  creator?: Pick<UserSummaryDto, 'id' | 'name' | 'email' | 'role'>;
  assignee?: Pick<UserSummaryDto, 'id' | 'name' | 'email' | 'role' | 'parentId' | 'department'>;
  startDate: string;
  deadline: string;
  startedAt: string | null;
  completedAt: string | null;
  tags: string[];
  parentTaskId: string | null;
  recurrenceRule: string | null;
  links: TaskLinkDto[];
  checklists?: TaskChecklistDto[];
  attachments?: AttachmentDto[];
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDto {
  id: string;
  userId: string;
  taskId: string | null;
  type: NotificationEventType;
  title: string;
  body: string;
  channel: NotificationChannel;
  status: NotificationStatus;
  retryCount: number;
  errorMessage: string | null;
  sentAt: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferenceDto {
  id: string;
  userId: string;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}

export interface EmployeeStatsDto {
  employee: UserSummaryDto;
  total: number;
  completed: number;
  inProgress: number;
  notStarted: number;
  underReview: number;
  overdue: number;
  remaining: number;
  completionPercent: number;
  onTimePercent: number;
  internsCount: number;
}

export interface AdminDashboardSummaryDto {
  totals: {
    employeesCount: number;
    internsCount: number;
    totalTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    notStartedTasks: number;
    underReviewTasks: number;
    overdueTasks: number;
    completionPercent: number;
  };
  employees: EmployeeStatsDto[];
}

export interface InternMonthlyGroupDto {
  status: TaskStatus;
  tasks: TaskDto[];
}

export interface InternMonthlyDashboardDto {
  month: string;
  total: number;
  completed: number;
  overdue: number;
  inProgress: number;
  notStarted: number;
  tasks: TaskDto[];
  groupedByStatus: InternMonthlyGroupDto[];
  calendarDays: Record<string, { total: number; statuses: TaskStatus[]; hasOverdue: boolean }>;
}

export interface ActivityLogDto {
  id: string;
  companyId: string;
  userId: string;
  user?: Pick<UserSummaryDto, 'id' | 'name' | 'role' | 'email'>;
  action: string;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ipAddress: string | null;
  createdAt: string;
}

export interface AuthTokensDto {
  accessToken: string;
  refreshToken?: string;
  requiresOtp?: boolean;
  otpToken?: string;
  user?: UserSummaryDto;
}

export const SOCKET_EVENTS = {
  TASK_CREATED: 'task.created',
  TASK_UPDATED: 'task.updated',
  TASK_STATUS_CHANGED: 'task.status_changed',
  TASK_PROGRESS_CHANGED: 'task.progress_changed',
  TASK_COMMENTED: 'task.commented',
  NOTIFICATION_NEW: 'notification.new',
  DASHBOARD_STATS_UPDATED: 'dashboard.stats_updated',
} as const;
