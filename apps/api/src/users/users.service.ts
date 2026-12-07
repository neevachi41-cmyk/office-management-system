import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { PrismaService } from '../prisma/prisma.module';

const safeUserSelect = {
  id: true,
  companyId: true,
  role: true,
  parentId: true,
  name: true,
  email: true,
  phone: true,
  whatsappOptIn: true,
  emailOptIn: true,
  avatarUrl: true,
  department: true,
  designation: true,
  status: true,
  twoFactorEnabled: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listEmployees(
    companyId: string,
    page = 1,
    limit = 20,
    search?: string,
  ) {
    const where: Record<string, unknown> = {
      companyId,
      role: Role.EMPLOYEE,
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { department: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: safeUserSelect,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: items,
      message: 'Employees retrieved',
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createEmployee(
    actor: AuthenticatedUser,
    input: {
      name: string;
      email: string;
      phone?: string;
      password: string;
      department?: string;
      designation?: string;
      whatsappOptIn?: boolean;
      emailOptIn?: boolean;
    },
    ipAddress?: string,
  ) {
    const email = input.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_EXISTS',
        message: 'A user with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const employee = await this.prisma.user.create({
      data: {
        companyId: actor.companyId,
        role: Role.EMPLOYEE,
        parentId: actor.id,
        name: input.name,
        email,
        phone: input.phone || null,
        passwordHash,
        department: input.department || null,
        designation: input.designation || null,
        whatsappOptIn: Boolean(input.whatsappOptIn),
        emailOptIn: input.emailOptIn ?? true,
        notificationPreference: {
          create: {
            emailEnabled: true,
            whatsappEnabled: true,
            pushEnabled: true,
          },
        },
      },
      select: safeUserSelect,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'EMPLOYEE_CREATED',
      entityType: 'USER',
      entityId: employee.id,
      after: { name: employee.name, email: employee.email, department: employee.department },
      ipAddress,
    });

    return employee;
  }

  async updateEmployee(
    actor: AuthenticatedUser,
    employeeId: string,
    input: Record<string, unknown>,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.user.findFirst({
      where: {
        id: employeeId,
        companyId: actor.companyId,
        role: Role.EMPLOYEE,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'EMPLOYEE_NOT_FOUND', message: 'Employee not found' });
    }

    const updated = await this.prisma.user.update({
      where: { id: employeeId },
      data: input,
      select: safeUserSelect,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'USER',
      entityId: employeeId,
      before: { name: existing.name, status: existing.status, department: existing.department },
      after: { name: updated.name, status: updated.status, department: updated.department },
      ipAddress,
    });

    return updated;
  }

  async deleteEmployee(actor: AuthenticatedUser, employeeId: string, ipAddress?: string) {
    const existing = await this.prisma.user.findFirst({
      where: {
        id: employeeId,
        companyId: actor.companyId,
        role: Role.EMPLOYEE,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'EMPLOYEE_NOT_FOUND', message: 'Employee not found' });
    }

    await this.prisma.user.update({
      where: { id: employeeId },
      data: { deletedAt: new Date(), status: 'INACTIVE' },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'EMPLOYEE_DELETED',
      entityType: 'USER',
      entityId: employeeId,
      before: { email: existing.email },
      ipAddress,
    });

    return { deleted: true };
  }

  async getEmployeeInterns(
    actor: AuthenticatedUser,
    employeeId: string,
    page = 1,
    limit = 20,
    search?: string,
  ) {
    if (actor.role === Role.EMPLOYEE && actor.id !== employeeId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_HIERARCHY',
        message: 'Employees can only view their own interns',
      });
    }

    const employee = await this.prisma.user.findFirst({
      where: {
        id: employeeId,
        companyId: actor.companyId,
        role: Role.EMPLOYEE,
        deletedAt: null,
      },
    });
    if (!employee) {
      throw new NotFoundException({ code: 'EMPLOYEE_NOT_FOUND', message: 'Employee not found' });
    }

    const where: Record<string, unknown> = {
      companyId: actor.companyId,
      role: Role.INTERN,
      parentId: employeeId,
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: safeUserSelect,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: items,
      message: 'Interns retrieved',
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async listInterns(actor: AuthenticatedUser, page = 1, limit = 20, search?: string) {
    const where: Record<string, unknown> = {
      companyId: actor.companyId,
      role: Role.INTERN,
      deletedAt: null,
      ...(actor.role === Role.EMPLOYEE ? { parentId: actor.id } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: safeUserSelect,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: items,
      message: 'Interns retrieved',
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createIntern(
    actor: AuthenticatedUser,
    input: {
      name: string;
      email: string;
      phone?: string;
      password: string;
      department?: string;
      designation?: string;
      whatsappOptIn?: boolean;
      emailOptIn?: boolean;
    },
    ipAddress?: string,
  ) {
    const email = input.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_EXISTS',
        message: 'A user with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const intern = await this.prisma.user.create({
      data: {
        companyId: actor.companyId,
        role: Role.INTERN,
        parentId: actor.id,
        name: input.name,
        email,
        phone: input.phone || null,
        passwordHash,
        department: input.department || null,
        designation: input.designation || null,
        whatsappOptIn: Boolean(input.whatsappOptIn),
        emailOptIn: input.emailOptIn ?? true,
        notificationPreference: {
          create: {
            emailEnabled: true,
            whatsappEnabled: true,
            pushEnabled: true,
          },
        },
      },
      select: safeUserSelect,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'INTERN_CREATED',
      entityType: 'USER',
      entityId: intern.id,
      after: { name: intern.name, email: intern.email, parentId: actor.id },
      ipAddress,
    });

    return intern;
  }

  async updateIntern(
    actor: AuthenticatedUser,
    internId: string,
    input: Record<string, unknown>,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.user.findFirst({
      where: {
        id: internId,
        companyId: actor.companyId,
        role: Role.INTERN,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'INTERN_NOT_FOUND', message: 'Intern not found' });
    }
    if (actor.role === Role.EMPLOYEE && existing.parentId !== actor.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_HIERARCHY',
        message: 'You can only manage your own interns',
      });
    }

    const updated = await this.prisma.user.update({
      where: { id: internId },
      data: input,
      select: safeUserSelect,
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'INTERN_UPDATED',
      entityType: 'USER',
      entityId: internId,
      before: { name: existing.name, status: existing.status },
      after: { name: updated.name, status: updated.status },
      ipAddress,
    });

    return updated;
  }

  async deleteIntern(actor: AuthenticatedUser, internId: string, ipAddress?: string) {
    const existing = await this.prisma.user.findFirst({
      where: {
        id: internId,
        companyId: actor.companyId,
        role: Role.INTERN,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'INTERN_NOT_FOUND', message: 'Intern not found' });
    }
    if (actor.role === Role.EMPLOYEE && existing.parentId !== actor.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_HIERARCHY',
        message: 'You can only delete your own interns',
      });
    }

    await this.prisma.user.update({
      where: { id: internId },
      data: { deletedAt: new Date(), status: 'INACTIVE' },
    });

    await this.audit.log({
      companyId: actor.companyId,
      userId: actor.id,
      action: 'INTERN_DELETED',
      entityType: 'USER',
      entityId: internId,
      before: { email: existing.email },
      ipAddress,
    });

    return { deleted: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        ...safeUserSelect,
        notificationPreference: true,
        company: { select: { id: true, name: true, timezone: true, logoUrl: true } },
      },
    });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    return user;
  }

  async updateMe(userId: string, input: Record<string, unknown>) {
    // Prevent privilege escalation via /me
    const { name, phone, whatsappOptIn, emailOptIn, avatarUrl, twoFactorEnabled } = input;
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(name !== undefined ? { name: String(name) } : {}),
        ...(phone !== undefined ? { phone: phone as string | null } : {}),
        ...(whatsappOptIn !== undefined ? { whatsappOptIn: Boolean(whatsappOptIn) } : {}),
        ...(emailOptIn !== undefined ? { emailOptIn: Boolean(emailOptIn) } : {}),
        ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl as string | null } : {}),
        ...(twoFactorEnabled !== undefined ? { twoFactorEnabled: Boolean(twoFactorEnabled) } : {}),
      },
      select: safeUserSelect,
    });
  }

  async updateNotificationPreferences(
    userId: string,
    input: {
      emailEnabled?: boolean;
      whatsappEnabled?: boolean;
      pushEnabled?: boolean;
      quietHoursStart?: string | null;
      quietHoursEnd?: string | null;
    },
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: input,
      create: {
        userId,
        emailEnabled: input.emailEnabled ?? true,
        whatsappEnabled: input.whatsappEnabled ?? true,
        pushEnabled: input.pushEnabled ?? true,
        quietHoursStart: input.quietHoursStart ?? null,
        quietHoursEnd: input.quietHoursEnd ?? null,
      },
    });
  }

  async registerDeviceToken(userId: string, token: string, platform: 'ANDROID' | 'IOS' | 'WEB') {
    await this.prisma.deviceToken.upsert({
      where: { token },
      update: { userId, platform, deletedAt: null },
      create: { userId, token, platform },
    });
    return { registered: true };
  }
}
