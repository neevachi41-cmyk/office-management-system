import { Logger } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';

type Row = Record<string, any>;

interface DemoStore {
  companies: Row[];
  users: Row[];
  tasks: Row[];
  taskLinks: Row[];
  taskUpdates: Row[];
  taskChecklists: Row[];
  attachments: Row[];
  notifications: Row[];
  notificationPreferences: Row[];
  deviceTokens: Row[];
  refreshTokens: Row[];
  activityLogs: Row[];
  reminders: Row[];
}

function matchesCondition(row: Row, where: Row | undefined, store: DemoStore): boolean {
  if (!where) return true;

  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;

    if (key === 'AND' && Array.isArray(cond)) {
      if (!cond.every((sub) => matchesCondition(row, sub, store))) return false;
      continue;
    }

    if (key === 'OR' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesCondition(row, sub, store))) return false;
      continue;
    }

    // Relation filter support (e.g. task.assignee = { parentId: ... })
    if (key === 'assignee' && cond && typeof cond === 'object') {
      const assignee = store.users.find((u) => u.id === row.assignedTo);
      if (!assignee || !matchesCondition(assignee, cond, store)) return false;
      continue;
    }

    const val = row[key];

    if (cond === null) {
      if (val !== null && val !== undefined) return false;
      continue;
    }

    if (typeof cond === 'object' && !(cond instanceof Date)) {
      if ('in' in cond && Array.isArray(cond.in)) {
        if (!cond.in.includes(val)) return false;
      }
      if ('notIn' in cond && Array.isArray(cond.notIn)) {
        if (cond.notIn.includes(val)) return false;
      }
      if ('not' in cond) {
        if (val === cond.not) return false;
      }
      if ('contains' in cond) {
        const needle = String(cond.contains).toLowerCase();
        if (!String(val ?? '').toLowerCase().includes(needle)) return false;
      }
      if ('gt' in cond) {
        const cmp = cond.gt instanceof Date ? cond.gt.getTime() : Number(cond.gt);
        const cur = val instanceof Date ? val.getTime() : new Date(val).getTime();
        if (!(cur > cmp)) return false;
      }
      if ('gte' in cond) {
        const cmp = cond.gte instanceof Date ? cond.gte.getTime() : Number(cond.gte);
        const cur = val instanceof Date ? val.getTime() : new Date(val).getTime();
        if (!(cur >= cmp)) return false;
      }
      if ('lt' in cond) {
        const cmp = cond.lt instanceof Date ? cond.lt.getTime() : Number(cond.lt);
        const cur = val instanceof Date ? val.getTime() : new Date(val).getTime();
        if (!(cur < cmp)) return false;
      }
      if ('lte' in cond) {
        const cmp = cond.lte instanceof Date ? cond.lte.getTime() : Number(cond.lte);
        const cur = val instanceof Date ? val.getTime() : new Date(val).getTime();
        if (!(cur <= cmp)) return false;
      }
      continue;
    }

    if (val !== cond) return false;
  }

  return true;
}

function projectRow(
  row: Row,
  args: { select?: Row; include?: Row } | undefined,
  tableName: keyof DemoStore,
  store: DemoStore,
): Row {
  const resolveRelation = (relName: string, relCfg: any): any => {
    if (!relCfg) return undefined;

    if (tableName === 'users') {
      if (relName === 'notificationPreference') {
        return store.notificationPreferences.find((p) => p.userId === row.id) ?? null;
      }
      if (relName === 'company') {
        const comp = store.companies.find((c) => c.id === row.companyId);
        return comp ? projectRow(comp, typeof relCfg === 'object' ? relCfg : undefined, 'companies', store) : null;
      }
      if (relName === 'subordinates') {
        return store.users
          .filter((u) => u.parentId === row.id && matchesCondition(u, relCfg?.where, store))
          .map((u) => projectRow(u, typeof relCfg === 'object' ? relCfg : undefined, 'users', store));
      }
    }

    if (tableName === 'tasks') {
      if (relName === 'creator') {
        const u = store.users.find((x) => x.id === row.createdBy);
        return u ? projectRow(u, typeof relCfg === 'object' ? relCfg : undefined, 'users', store) : null;
      }
      if (relName === 'assignee') {
        const u = store.users.find((x) => x.id === row.assignedTo);
        return u ? projectRow(u, typeof relCfg === 'object' ? relCfg : undefined, 'users', store) : null;
      }
      if (relName === 'links') {
        return store.taskLinks
          .filter((l) => l.taskId === row.id && matchesCondition(l, relCfg?.where, store))
          .map((l) => ({ ...l }));
      }
      if (relName === 'checklists') {
        return store.taskChecklists
          .filter((c) => c.taskId === row.id && matchesCondition(c, relCfg?.where, store))
          .map((c) => ({ ...c }));
      }
      if (relName === 'attachments') {
        return store.attachments
          .filter((a) => a.taskId === row.id && matchesCondition(a, relCfg?.where, store))
          .map((a) => ({ ...a }));
      }
      if (relName === 'updates') {
        return store.taskUpdates
          .filter((u) => u.taskId === row.id && matchesCondition(u, relCfg?.where, store))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .map((u) => projectRow(u, typeof relCfg === 'object' ? relCfg : undefined, 'taskUpdates', store));
      }
    }

    if (
      (tableName === 'taskUpdates' || tableName === 'activityLogs' || tableName === 'refreshTokens') &&
      relName === 'user'
    ) {
      const u = store.users.find((x) => x.id === row.userId);
      return u ? projectRow(u, typeof relCfg === 'object' ? relCfg : undefined, 'users', store) : null;
    }

    return undefined;
  };

  if (args?.select) {
    const out: Row = {};
    for (const [k, v] of Object.entries(args.select)) {
      if (!v) continue;
      const rel = resolveRelation(k, v);
      out[k] = rel !== undefined ? rel : row[k];
    }
    return out;
  }

  const out: Row = { ...row };
  if (args?.include) {
    for (const [k, v] of Object.entries(args.include)) {
      if (!v) continue;
      const rel = resolveRelation(k, v);
      if (rel !== undefined) out[k] = rel;
    }
  }
  return out;
}

function createDelegate(tableName: keyof DemoStore, store: DemoStore) {
  const getRows = () => store[tableName];

  return {
    async findFirst(args: any = {}) {
      const matches = getRows().filter((r) => matchesCondition(r, args.where, store));
      if (matches.length === 0) return null;
      return projectRow(matches[0], args, tableName, store);
    },

    async findUnique(args: any = {}) {
      const matches = getRows().filter((r) => matchesCondition(r, args.where, store));
      if (matches.length === 0) return null;
      return projectRow(matches[0], args, tableName, store);
    },

    async findMany(args: any = {}) {
      let rows = getRows().filter((r) => matchesCondition(r, args.where, store));

      if (args.orderBy) {
        const [field, dir] = Object.entries(args.orderBy)[0] as [string, 'asc' | 'desc'];
        rows = [...rows].sort((a, b) => {
          const av = a[field] instanceof Date ? a[field].getTime() : a[field];
          const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
          if (av < bv) return dir === 'asc' ? -1 : 1;
          if (av > bv) return dir === 'asc' ? 1 : -1;
          return 0;
        });
      }

      if (typeof args.skip === 'number') {
        rows = rows.slice(args.skip);
      }
      if (typeof args.take === 'number') {
        rows = rows.slice(0, args.take);
      }

      return rows.map((r) => projectRow(r, args, tableName, store));
    },

    async count(args: any = {}) {
      return getRows().filter((r) => matchesCondition(r, args.where, store)).length;
    },

    async create(args: any) {
      const now = new Date();
      const rawData = { ...args.data };
      const id = rawData.id ?? crypto.randomUUID();

      // Handle nested creates cleanly
      if (tableName === 'users' && rawData.notificationPreference?.create) {
        store.notificationPreferences.push({
          id: crypto.randomUUID(),
          userId: id,
          emailEnabled: true,
          whatsappEnabled: true,
          pushEnabled: true,
          quietHoursStart: null,
          quietHoursEnd: null,
          ...rawData.notificationPreference.create,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        });
        delete rawData.notificationPreference;
      }

      if (tableName === 'tasks') {
        if (rawData.links?.create) {
          const items = Array.isArray(rawData.links.create)
            ? rawData.links.create
            : [rawData.links.create];
          for (const l of items) {
            store.taskLinks.push({
              id: crypto.randomUUID(),
              taskId: id,
              ...l,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            });
          }
          delete rawData.links;
        }
        if (rawData.checklists?.create) {
          const items = Array.isArray(rawData.checklists.create)
            ? rawData.checklists.create
            : [rawData.checklists.create];
          for (const c of items) {
            store.taskChecklists.push({
              id: crypto.randomUUID(),
              taskId: id,
              ...c,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            });
          }
          delete rawData.checklists;
        }
        if (rawData.updates?.create) {
          const items = Array.isArray(rawData.updates.create)
            ? rawData.updates.create
            : [rawData.updates.create];
          for (const u of items) {
            store.taskUpdates.push({
              id: crypto.randomUUID(),
              taskId: id,
              oldValue: null,
              newValue: null,
              message: null,
              ...u,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            });
          }
          delete rawData.updates;
        }
      }

      const row: Row = {
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
        ...rawData,
        id,
      };
      getRows().push(row);
      return projectRow(row, args, tableName, store);
    },

    async update(args: any) {
      const idx = getRows().findIndex((r) => matchesCondition(r, args.where, store));
      if (idx === -1) throw new Error(`Record not found in ${tableName}`);
      const existing = getRows()[idx];
      const now = new Date();
      const rawData = { ...args.data };

      if (tableName === 'tasks') {
        if (rawData.updates?.create) {
          const items = Array.isArray(rawData.updates.create)
            ? rawData.updates.create
            : [rawData.updates.create];
          for (const u of items) {
            store.taskUpdates.push({
              id: crypto.randomUUID(),
              taskId: existing.id,
              oldValue: null,
              newValue: null,
              message: null,
              ...u,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            });
          }
          delete rawData.updates;
        }
        if (rawData.links?.create) {
          const items = Array.isArray(rawData.links.create)
            ? rawData.links.create
            : [rawData.links.create];
          for (const l of items) {
            store.taskLinks.push({
              id: crypto.randomUUID(),
              taskId: existing.id,
              ...l,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            });
          }
          delete rawData.links;
        }
      }

      for (const [k, v] of Object.entries(rawData)) {
        if (v && typeof v === 'object' && 'increment' in v) {
          rawData[k] = Number(existing[k] ?? 0) + Number((v as { increment: number }).increment);
        }
      }

      const updated = { ...existing, ...rawData, updatedAt: now };
      getRows()[idx] = updated;
      return projectRow(updated, args, tableName, store);
    },

    async updateMany(args: any) {
      let count = 0;
      const now = new Date();
      for (let i = 0; i < getRows().length; i++) {
        if (matchesCondition(getRows()[i], args.where, store)) {
          getRows()[i] = { ...getRows()[i], ...args.data, updatedAt: now };
          count++;
        }
      }
      return { count };
    },

    async upsert(args: any) {
      const idx = getRows().findIndex((r) => matchesCondition(r, args.where, store));
      if (idx >= 0) {
        return this.update({ where: args.where, data: args.update });
      }
      return this.create({ data: args.create });
    },

    async deleteMany(args: any = {}) {
      const before = getRows().length;
      store[tableName] = getRows().filter((r) => !matchesCondition(r, args.where, store)) as any;
      return { count: before - getRows().length };
    },
  };
}

function buildSeededStore(): DemoStore {
  const now = new Date();
  const passwordHash = bcrypt.hashSync('Password123!', 8);
  const companyId = '00000000-0000-4000-8000-000000000001';

  const store: DemoStore = {
    companies: [
      {
        id: companyId,
        name: 'Apex Digital Operations Pvt Ltd',
        logoUrl: null,
        timezone: 'Asia/Kolkata',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ],
    users: [],
    tasks: [],
    taskLinks: [],
    taskUpdates: [],
    taskChecklists: [],
    attachments: [],
    notifications: [],
    notificationPreferences: [],
    deviceTokens: [],
    refreshTokens: [],
    activityLogs: [],
    reminders: [],
  };

  const admin = {
    id: '00000000-0000-4000-8000-000000000010',
    companyId,
    role: 'ADMIN',
    parentId: null,
    name: 'Aarav Mehta (Admin)',
    email: 'admin@oms.company',
    phone: '+919800000001',
    whatsappOptIn: true,
    emailOptIn: true,
    passwordHash,
    avatarUrl: null,
    department: 'Executive',
    designation: 'Company Head',
    status: 'ACTIVE',
    lastLoginAt: null,
    twoFactorEnabled: false,
    twoFactorSecret: null,
    failedLoginCount: 0,
    lockedUntil: null,
    resetTokenHash: null,
    resetTokenExpires: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  const employees = [
    {
      id: '00000000-0000-4000-8000-000000000021',
      parentId: admin.id,
      name: 'Priya Sharma',
      email: 'priya.sharma@oms.company',
      phone: '+919800000011',
      department: 'Engineering',
      designation: 'Senior Engineering Lead',
    },
    {
      id: '00000000-0000-4000-8000-000000000022',
      parentId: admin.id,
      name: 'Rohan Verma',
      email: 'rohan.verma@oms.company',
      phone: '+919800000012',
      department: 'Growth & Marketing',
      designation: 'Marketing Manager',
    },
    {
      id: '00000000-0000-4000-8000-000000000023',
      parentId: admin.id,
      name: 'Neha Kapoor',
      email: 'neha.kapoor@oms.company',
      phone: '+919800000013',
      department: 'Operations',
      designation: 'Operations Lead',
    },
  ].map((e) => ({
    ...admin,
    ...e,
    role: 'EMPLOYEE',
  }));

  const interns = [
    {
      id: '00000000-0000-4000-8000-000000000031',
      parentId: employees[0].id,
      name: 'Kabir Joshi',
      email: 'kabir.intern@oms.company',
      phone: '+919800000101',
      department: 'Engineering',
      designation: 'Frontend Intern',
    },
    {
      id: '00000000-0000-4000-8000-000000000032',
      parentId: employees[0].id,
      name: 'Ananya Nair',
      email: 'ananya.intern@oms.company',
      phone: '+919800000102',
      department: 'Engineering',
      designation: 'Backend Intern',
    },
    {
      id: '00000000-0000-4000-8000-000000000033',
      parentId: employees[1].id,
      name: 'Dev Patel',
      email: 'dev.intern@oms.company',
      phone: '+919800000103',
      department: 'Growth & Marketing',
      designation: 'Content Intern',
    },
    {
      id: '00000000-0000-4000-8000-000000000034',
      parentId: employees[1].id,
      name: 'Meera Iyer',
      email: 'meera.intern@oms.company',
      phone: '+919800000104',
      department: 'Growth & Marketing',
      designation: 'SEO Intern',
    },
    {
      id: '00000000-0000-4000-8000-000000000035',
      parentId: employees[2].id,
      name: 'Siddharth Rao',
      email: 'siddharth.intern@oms.company',
      phone: '+919800000105',
      department: 'Operations',
      designation: 'Operations Intern',
    },
  ].map((i) => ({
    ...admin,
    ...i,
    role: 'INTERN',
  }));

  store.users.push(admin, ...employees, ...interns);
  for (const u of store.users) {
    store.notificationPreferences.push({
      id: crypto.randomUUID(),
      userId: u.id,
      emailEnabled: true,
      whatsappEnabled: true,
      pushEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  }

  const priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
  const statuses = ['NOT_STARTED', 'STARTED', 'IN_PROGRESS', 'UNDER_REVIEW', 'COMPLETED'];
  const addDays = (base: Date, days: number) => new Date(base.getTime() + days * 86400000);

  // 12 tasks assigned by Admin -> Employees
  for (let idx = 0; idx < 12; idx++) {
    const assignee = employees[idx % employees.length];
    const startDate = addDays(now, -35 + idx * 6);
    const deadline = addDays(startDate, 5 + (idx % 4));
    const status = statuses[idx % statuses.length];
    const progressPercent =
      status === 'COMPLETED'
        ? 100
        : status === 'UNDER_REVIEW'
          ? 90
          : status === 'IN_PROGRESS'
            ? 55
            : status === 'STARTED'
              ? 20
              : 0;
    const taskId = `10000000-0000-4000-8000-0000000000${String(idx + 1).padStart(2, '0')}`;

    store.tasks.push({
      id: taskId,
      companyId,
      title: `Employee Initiative #${idx + 1}: ${assignee.department} Deliverable`,
      description: `Complete the ${assignee.department} milestone #${idx + 1}. Review Google Drive documentation and update progress daily.`,
      priority: priorities[idx % priorities.length],
      status,
      progressPercent,
      createdBy: admin.id,
      assignedTo: assignee.id,
      startDate,
      deadline,
      startedAt: progressPercent > 0 ? addDays(startDate, 1) : null,
      completedAt: status === 'COMPLETED' ? addDays(startDate, 4) : null,
      tags: [assignee.department.toLowerCase(), 'q-milestone'],
      parentTaskId: null,
      recurrenceRule: null,
      createdAt: startDate,
      updatedAt: now,
      deletedAt: null,
    });

    store.taskLinks.push({
      id: crypto.randomUUID(),
      taskId,
      label: 'Task Brief & Requirements',
      driveUrl: `https://docs.google.com/document/d/emp-brief-${idx + 1}/edit`,
      type: 'DETAILS',
      addedBy: admin.id,
      createdAt: startDate,
      updatedAt: startDate,
      deletedAt: null,
    });

    store.taskChecklists.push(
      {
        id: crypto.randomUUID(),
        taskId,
        text: 'Review task brief on Google Drive',
        isDone: progressPercent >= 20,
        createdAt: startDate,
        updatedAt: startDate,
        deletedAt: null,
      },
      {
        id: crypto.randomUUID(),
        taskId,
        text: 'Submit Drive link for review',
        isDone: status === 'COMPLETED',
        createdAt: startDate,
        updatedAt: startDate,
        deletedAt: null,
      },
    );

    store.taskUpdates.push({
      id: crypto.randomUUID(),
      taskId,
      userId: assignee.id,
      type: 'COMMENT',
      oldValue: null,
      newValue: null,
      message: `Task reviewed by ${assignee.name}; execution underway.`,
      createdAt: startDate,
      updatedAt: startDate,
      deletedAt: null,
    });

    store.activityLogs.push({
      id: crypto.randomUUID(),
      companyId,
      userId: admin.id,
      action: 'TASK_CREATED',
      entityType: 'TASK',
      entityId: taskId,
      before: null,
      after: { title: `Employee Initiative #${idx + 1}`, assignedTo: assignee.email, status },
      ipAddress: '127.0.0.1',
      createdAt: startDate,
      updatedAt: startDate,
      deletedAt: null,
    });
  }

  // 18 tasks assigned by Employees -> Interns across 3 months
  for (let idx = 0; idx < 18; idx++) {
    const intern = interns[idx % interns.length];
    const startDate = addDays(now, -40 + idx * 5);
    const deadline = addDays(startDate, 3 + (idx % 5));
    const status = statuses[(idx + 1) % statuses.length];
    const progressPercent =
      status === 'COMPLETED'
        ? 100
        : status === 'UNDER_REVIEW'
          ? 95
          : status === 'IN_PROGRESS'
            ? 60
            : status === 'STARTED'
              ? 25
              : 0;
    const taskId = `20000000-0000-4000-8000-0000000000${String(idx + 1).padStart(2, '0')}`;

    store.tasks.push({
      id: taskId,
      companyId,
      title: `Intern Assignment #${idx + 1}: ${intern.designation} Sprint`,
      description: `Execute sprint deliverable #${idx + 1} for ${intern.name}. Open the Task Details Google Drive doc for SOP & templates.`,
      priority: priorities[(idx + 1) % priorities.length],
      status,
      progressPercent,
      createdBy: intern.parentId!,
      assignedTo: intern.id,
      startDate,
      deadline,
      startedAt: progressPercent > 0 ? addDays(startDate, 0.5) : null,
      completedAt: status === 'COMPLETED' ? addDays(startDate, 3) : null,
      tags: ['intern-sprint', intern.department.toLowerCase()],
      parentTaskId: null,
      recurrenceRule: null,
      createdAt: startDate,
      updatedAt: now,
      deletedAt: null,
    });

    store.taskLinks.push({
      id: crypto.randomUUID(),
      taskId,
      label: 'Task Details & SOP',
      driveUrl: `https://drive.google.com/file/d/intern-sop-${idx + 1}/view`,
      type: 'DETAILS',
      addedBy: intern.parentId!,
      createdAt: startDate,
      updatedAt: startDate,
      deletedAt: null,
    });

    store.notifications.push({
      id: crypto.randomUUID(),
      userId: intern.id,
      taskId,
      type: 'TASK_ASSIGNED',
      title: `New task assigned: Intern Assignment #${idx + 1}`,
      body: `Deadline: ${deadline.toISOString().slice(0, 10)}. Open Task Details on Google Drive.`,
      channel: 'IN_APP',
      status: 'DELIVERED',
      idempotencyKey: `seed-${taskId}`,
      retryCount: 0,
      errorMessage: null,
      sentAt: startDate,
      readAt: null,
      createdAt: startDate,
      updatedAt: startDate,
      deletedAt: null,
    });
  }

  return store;
}

export function createDemoPrismaClient() {
  const logger = new Logger('DemoPrisma');
  const store = buildSeededStore();
  logger.warn(
    'DEMO_MODE=true active — running with in-memory dummy data (1 Admin, 3 Employees, 5 Interns, 30 Tasks). Set DEMO_MODE=false for PostgreSQL.',
  );

  return {
    company: createDelegate('companies', store),
    user: createDelegate('users', store),
    task: createDelegate('tasks', store),
    taskLink: createDelegate('taskLinks', store),
    taskUpdate: createDelegate('taskUpdates', store),
    taskChecklist: createDelegate('taskChecklists', store),
    attachment: createDelegate('attachments', store),
    notification: createDelegate('notifications', store),
    notificationPreference: createDelegate('notificationPreferences', store),
    deviceToken: createDelegate('deviceTokens', store),
    refreshToken: createDelegate('refreshTokens', store),
    activityLog: createDelegate('activityLogs', store),
    reminder: createDelegate('reminders', store),
    async $queryRaw() {
      return [{ '?column?': 1 }];
    },
    async $connect() {
      return undefined;
    },
    async $disconnect() {
      return undefined;
    },
    async onModuleInit() {
      return undefined;
    },
    async onModuleDestroy() {
      return undefined;
    },
  };
}
