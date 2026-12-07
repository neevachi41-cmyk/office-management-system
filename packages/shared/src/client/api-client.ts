import {
  ActivityLogDto,
  AdminDashboardSummaryDto,
  ApiResponse,
  AuthTokensDto,
  EmployeeStatsDto,
  InternMonthlyDashboardDto,
  NotificationDto,
  NotificationPreferenceDto,
  PaginationMeta,
  TaskDto,
  TaskLinkDto,
  TaskUpdateDto,
  UserSummaryDto,
} from '../types/index.js';

export interface ApiClientConfig {
  baseUrl: string;
  useCredentials?: boolean;
  getAccessToken?: () => string | null | Promise<string | null>;
  onRefreshToken?: () => Promise<string | null>;
  onUnauthorized?: () => void;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiResult<T> {
  data: T;
  message: string;
  meta?: PaginationMeta;
}

/**
 * Shared typed REST API client used across both the React web app and React Native mobile app.
 */
export class OmsApiClient {
  private refreshPromise: Promise<string | null> | null = null;

  constructor(private readonly config: ApiClientConfig) {}

  private buildQuery(params?: Record<string, unknown>): string {
    if (!params) return '';
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        search.append(key, String(value));
      }
    });
    const str = search.toString();
    return str ? `?${str}` : '';
  }

  async request<T>(
    path: string,
    init: RequestInit = {},
    retryOnAuth = true,
  ): Promise<ApiResult<T>> {
    const token = this.config.getAccessToken ? await this.config.getAccessToken() : null;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const url = `${this.config.baseUrl.replace(/\/$/, '')}${path}`;
    const response = await fetch(url, {
      ...init,
      headers,
      credentials: this.config.useCredentials ? 'include' : 'omit',
    });

    if (response.status === 401 && retryOnAuth && this.config.onRefreshToken) {
      if (!this.refreshPromise) {
        this.refreshPromise = this.config.onRefreshToken().finally(() => {
          this.refreshPromise = null;
        });
      }
      const nextToken = await this.refreshPromise;
      if (nextToken) {
        return this.request<T>(path, init, false);
      }
      this.config.onUnauthorized?.();
    }

    const payload = (await response.json().catch(() => null)) as ApiResponse<T> | null;

    if (!response.ok || !payload || !payload.success) {
      const errorBody = payload && !payload.success ? payload.error : undefined;
      throw new ApiClientError(
        response.status,
        errorBody?.code ?? 'HTTP_ERROR',
        errorBody?.message ?? response.statusText ?? 'Request failed',
        errorBody?.details,
      );
    }

    return {
      data: payload.data,
      message: payload.message,
      meta: payload.meta,
    };
  }

  // Auth
  login(body: { email: string; password: string; deviceInfo?: string }) {
    return this.request<AuthTokensDto>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }, false);
  }

  verifyOtp(body: { otpToken: string; code: string; deviceInfo?: string }) {
    return this.request<AuthTokensDto>('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify(body),
    }, false);
  }

  refresh(body?: { refreshToken?: string; deviceInfo?: string }) {
    return this.request<AuthTokensDto>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }, false);
  }

  logout(body?: { refreshToken?: string }) {
    return this.request<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    });
  }

  logoutAll() {
    return this.request<{ revokedCount: number }>('/auth/logout-all', {
      method: 'POST',
    });
  }

  forgotPassword(email: string) {
    return this.request<{ sent: boolean }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }, false);
  }

  resetPassword(body: { token: string; newPassword: string }) {
    return this.request<{ reset: boolean }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }, false);
  }

  changePassword(body: { currentPassword: string; newPassword: string }) {
    return this.request<{ changed: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  // Profile & Preferences
  getMe() {
    return this.request<UserSummaryDto & { notificationPreference?: NotificationPreferenceDto }>('/me');
  }

  updateMe(body: Record<string, unknown>) {
    return this.request<UserSummaryDto>('/me', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  updateNotificationPreferences(body: Partial<NotificationPreferenceDto>) {
    return this.request<NotificationPreferenceDto>('/me/notification-preferences', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  registerDeviceToken(body: { token: string; platform: string }) {
    return this.request<{ registered: boolean }>('/me/device-token', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  // Employees & Interns
  getEmployees(params?: Record<string, unknown>) {
    return this.request<UserSummaryDto[]>(`/employees${this.buildQuery(params)}`);
  }

  createEmployee(body: Record<string, unknown>) {
    return this.request<UserSummaryDto>('/employees', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  updateEmployee(id: string, body: Record<string, unknown>) {
    return this.request<UserSummaryDto>(`/employees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  deleteEmployee(id: string) {
    return this.request<{ deleted: boolean }>(`/employees/${id}`, { method: 'DELETE' });
  }

  getEmployeeInterns(employeeId: string, params?: Record<string, unknown>) {
    return this.request<UserSummaryDto[]>(
      `/employees/${employeeId}/interns${this.buildQuery(params)}`,
    );
  }

  getInterns(params?: Record<string, unknown>) {
    return this.request<UserSummaryDto[]>(`/interns${this.buildQuery(params)}`);
  }

  createIntern(body: Record<string, unknown>) {
    return this.request<UserSummaryDto>('/interns', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  updateIntern(id: string, body: Record<string, unknown>) {
    return this.request<UserSummaryDto>(`/interns/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  deleteIntern(id: string) {
    return this.request<{ deleted: boolean }>(`/interns/${id}`, { method: 'DELETE' });
  }

  // Tasks
  getTasks(params?: Record<string, unknown>) {
    return this.request<TaskDto[]>(`/tasks${this.buildQuery(params)}`);
  }

  getTask(id: string) {
    return this.request<TaskDto & { updates: TaskUpdateDto[] }>(`/tasks/${id}`);
  }

  createTask(body: Record<string, unknown>) {
    return this.request<TaskDto>('/tasks', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  updateTask(id: string, body: Record<string, unknown>) {
    return this.request<TaskDto>(`/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  deleteTask(id: string) {
    return this.request<{ deleted: boolean }>(`/tasks/${id}`, { method: 'DELETE' });
  }

  updateTaskStatus(id: string, body: Record<string, unknown>) {
    return this.request<TaskDto>(`/tasks/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  updateTaskProgress(id: string, body: { progressPercent: number; comment?: string }) {
    return this.request<TaskDto>(`/tasks/${id}/progress`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  reassignTask(id: string, body: { assignedTo: string; comment?: string }) {
    return this.request<TaskDto>(`/tasks/${id}/reassign`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  addTaskLink(id: string, body: { label: string; driveUrl: string; type?: string }) {
    return this.request<TaskLinkDto>(`/tasks/${id}/links`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  deleteTaskLink(taskId: string, linkId: string) {
    return this.request<{ deleted: boolean }>(`/tasks/${taskId}/links/${linkId}`, {
      method: 'DELETE',
    });
  }

  addTaskComment(id: string, message: string) {
    return this.request<TaskUpdateDto>(`/tasks/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  getTaskActivity(id: string) {
    return this.request<TaskUpdateDto[]>(`/tasks/${id}/activity`);
  }

  approveTask(id: string, comment?: string) {
    return this.request<TaskDto>(`/tasks/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    });
  }

  rejectTask(id: string, comment: string) {
    return this.request<TaskDto>(`/tasks/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    });
  }

  // Dashboards
  getAdminSummary() {
    return this.request<AdminDashboardSummaryDto>('/dashboard/admin/summary');
  }

  getAdminEmployees() {
    return this.request<EmployeeStatsDto[]>('/dashboard/admin/employees');
  }

  getAdminEmployeeDetail(id: string) {
    return this.request<{
      stats: EmployeeStatsDto;
      interns: Array<{
        intern: UserSummaryDto;
        total: number;
        completed: number;
        inProgress: number;
        notStarted: number;
        overdue: number;
        tasks: TaskDto[];
      }>;
      tasks: TaskDto[];
    }>(`/dashboard/admin/employees/${id}`);
  }

  getEmployeeSummary() {
    return this.request<{
      ownTasks: {
        total: number;
        completed: number;
        inProgress: number;
        notStarted: number;
        underReview: number;
        overdue: number;
        completionPercent: number;
      };
      internsStats: {
        totalInterns: number;
        totalTasks: number;
        completed: number;
        inProgress: number;
        notStarted: number;
        overdue: number;
      };
    }>('/dashboard/employee/summary');
  }

  getEmployeeInternsDashboard() {
    return this.request<
      Array<{
        intern: UserSummaryDto;
        total: number;
        completed: number;
        inProgress: number;
        notStarted: number;
        overdue: number;
        completionPercent: number;
      }>
    >('/dashboard/employee/interns');
  }

  getInternMonthlyDashboard(month?: string) {
    return this.request<InternMonthlyDashboardDto>(
      `/dashboard/intern/monthly${this.buildQuery({ month })}`,
    );
  }

  getActivityFeed(params?: Record<string, unknown>) {
    return this.request<ActivityLogDto[]>(`/dashboard/activity-feed${this.buildQuery(params)}`);
  }

  // Notifications
  getNotifications(params?: Record<string, unknown>) {
    return this.request<NotificationDto[]>(`/notifications${this.buildQuery(params)}`);
  }

  markNotificationRead(id: string) {
    return this.request<NotificationDto>(`/notifications/${id}/read`, { method: 'PATCH' });
  }

  markAllNotificationsRead() {
    return this.request<{ updatedCount: number }>('/notifications/read-all', { method: 'PATCH' });
  }
}
